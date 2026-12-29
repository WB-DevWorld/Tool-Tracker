#!/usr/bin/env python3
"""Daily storage report for a shared Docker server. It removes nothing.

It lists what uses the disk, who owns it, and what a clean-up could remove
under the server's policy. It can only run the Docker commands in READ_ONLY,
and there is no code here that removes anything. See README.md.
"""
import argparse
import fcntl
import fnmatch
import glob
import json
import os
import re
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone

READ_ONLY = {
    ("ps",), ("info",), ("container", "inspect"), ("image", "ls"),
    ("image", "inspect"), ("service", "ls"), ("service", "inspect"),
    ("system", "df"), ("volume", "ls"), ("volume", "inspect"),
}
LEVELS = [(95, "critical"), (90, "urgent"), (80, "act"), (70, "watch"), (0, "ok")]
PROJECT_KEYS = {"images", "compose", "keep", "locks", "references", "healthy"}
SETTLE_MINUTES = 30  # after a new container, a release may still be going on or back
QUIET_DAYS = 30
POLICY_KEYS = {"environment", "min_age_hours", "cache_limit_gb", "projects"}
COMPOSE_LABEL = "com.docker.compose.project"
KEEP_LABEL = "cetech.storage.keep"  # agreed between the teams that share the servers


class ReportError(Exception):
    """The facts are incomplete, so there is no safe report to give."""


def docker(*args):
    if args[:1] not in READ_ONLY and args[:2] not in READ_ONLY:
        raise ReportError(f"refused: docker {' '.join(args[:2])} is not a read-only command")
    try:
        done = subprocess.run(["docker", *args], capture_output=True, text=True, timeout=900)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise ReportError(f"docker {args[0]} did not answer: {type(error).__name__}") from None
    if done.returncode:
        raise ReportError(f"docker {' '.join(args[:2])} failed with code {done.returncode}")
    return done.stdout


def rows(text):
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def size(text):
    """Docker prints sizes such as 12.9MB, with powers of 1000."""
    match = re.match(r"([\d.]+)\s*([kMGTP]?)B", text or "")
    return int(float(match[1]) * 1000 ** " kMGTP".index(match[2] or " ")) if match else 0


def seconds(stamp):
    """Docker's time stamp as seconds, or 0 when it has none (year 1)."""
    match = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(\.\d+)?(Z|[+-]\d\d:\d\d)$", stamp or "")
    if not match or int(match[1]) < 1971:
        return 0
    zone = "+00:00" if match[8] == "Z" else match[8]
    whole = datetime.fromisoformat("{}-{}-{}T{}:{}:{}".format(*match.groups()[:6]) + zone).timestamp()
    return whole + float(match[7] or 0)


def check(condition, message):
    if not condition:
        raise ReportError(f"policy: {message}")


def load_policy(path):
    try:
        with open(path, encoding="utf-8") as file:
            policy = json.load(file)
    except (OSError, ValueError) as error:
        raise ReportError(f"policy: cannot read {path}: {type(error).__name__}") from None
    check(isinstance(policy, dict), "must be an object")
    check(not set(policy) - POLICY_KEYS, f"unknown setting {sorted(set(policy) - POLICY_KEYS)}")
    check(policy.get("environment") in ("development", "staging", "production"),
          "environment must be development, staging or production")
    policy.setdefault("min_age_hours", 72)
    policy.setdefault("cache_limit_gb", None)
    check(isinstance(policy["min_age_hours"], (int, float)) and policy["min_age_hours"] >= 72,
          "min_age_hours must be 72 or more")
    check(isinstance(policy.get("projects"), dict), "projects must be an object")
    for name, project in policy["projects"].items():
        check(isinstance(project, dict), f"{name} must be an object")
        check(not set(project) - PROJECT_KEYS, f"{name}: unknown setting {sorted(set(project) - PROJECT_KEYS)}")
        for key in ("images", "compose", "locks", "references"):
            check(isinstance(project.setdefault(key, []), list), f"{name}: {key} must be a list")
        for pattern in project["images"] + project["compose"]:
            check(isinstance(pattern, str) and re.match(r"[a-z0-9]", pattern),
                  f"{name}: a name must start with a letter or digit, not a wildcard")
        check(isinstance(project.setdefault("keep", 3), int) and project["keep"] >= 3,
              f"{name}: keep must be 3 or more")
        check(str(project.setdefault("healthy", None) or "/").startswith("/"), f"{name}: healthy needs a full path")
        for index, lock in enumerate(project["locks"]):
            lock = {"path": lock} if isinstance(lock, str) else lock
            check(isinstance(lock, dict) and str(lock.get("path", "")).startswith("/")
                  and not set(lock) - {"path", "may_be_absent"}, f"{name}: a lock needs a full path")
            project["locks"][index] = lock
        for reference in project["references"]:
            check(isinstance(reference, dict) and set(reference) == {"file", "keys"}
                  and str(reference["file"]).startswith("/") and isinstance(reference["keys"], list)
                  and reference["keys"], f"{name}: a reference needs a file and its keys")
    return policy


def lock_state(lock, proc):
    """Whether someone holds a flock, read from the kernel's list.

    Trying the lock would take it for a moment, and a deployment starting in
    that moment would skip its turn.
    """
    try:
        found = os.stat(lock["path"])
    except FileNotFoundError:
        return None if lock.get("may_be_absent") else "its lock file is missing"
    except OSError:
        return "its lock file cannot be read"
    try:
        with open(os.path.join(proc, "locks"), encoding="ascii") as file:
            held = {int(part.rsplit(":", 1)[1]) for line in file for part in line.split()
                    if re.fullmatch(r"[0-9a-f]+:[0-9a-f]+:\d+", part)}
    except OSError:
        return "locks cannot be read"
    return "a deployment or backup is running" if found.st_ino in held else None


def reference_values(project):
    """The versions named in deployment files. Only the named keys are read."""
    values = set()
    for reference in project["references"]:
        found = False
        try:
            with open(reference["file"], encoding="utf-8") as file:
                for line in file:
                    key, equals, value = line.strip().partition("=")
                    if equals and key in reference["keys"] and value.strip("\"' "):
                        values.add(value.strip("\"' "))
                        found = True
        except (OSError, UnicodeError):
            pass
        if not found:
            return values, "a file naming its versions cannot be read"
    return values, None


def healthy_releases(project):
    """The project's healthy releases, oldest first: one line each, written after its health check."""
    if not project["healthy"]:
        return [], "it keeps no record of healthy releases"
    try:
        with open(project["healthy"], encoding="utf-8") as file:
            return [set(line.split()) for line in file if line.strip()], None
    except (OSError, UnicodeError):
        return [], "its record of healthy releases cannot be read"


def build_running(proc):
    """True when any Docker client on the server is building or deploying."""
    busy = {"build", "bake", "--build", "up", "pull", "push", "load"}
    for path in glob.glob(os.path.join(proc, "[0-9]*", "cmdline")):
        try:
            with open(path, "rb") as file:
                command = file.read().decode("utf-8", "replace").split("\0")
        except OSError:
            continue  # it ended while we looked
        if os.path.basename(command[0]) in ("docker", "docker-compose", "docker-buildx") and busy & set(command[1:]):
            return True
    return False


def inspect_many(kind, ids, template):
    found = []
    for start in range(0, len(ids), 50):
        found += rows(docker(kind, "inspect", "--format", template, *ids[start:start + 50]))
    return found


# Templates name the fields they need, so environment values, commands and
# other places where secrets live never enter this program.
CONTAINER = ('{"id":{{json .Id}},"name":{{json .Name}},"image":{{json .Image}},"state":{{json .State.Status}},"created":{{json .Created}},'
             '"project":{{json (index .Config.Labels "' + COMPOSE_LABEL + '")}},"log":{{json .LogPath}},'
             '"log_limit":{{json (index .HostConfig.LogConfig.Config "max-size")}},'
             '"volumes":[{{range .Mounts}}{{if eq .Type "volume"}}{{json .Name}},{{end}}{{end}}null]}')
# Docker leaves empty image fields out, so these are read by key.
IMAGE = ('{"id":{{json (index . "Id")}},"tags":{{json (index . "RepoTags")}},"digests":{{json (index . "RepoDigests")}},'
         '"created":{{json (index . "Created")}},"tagged":{{json (index . "Metadata" "LastTagTime")}},'
         '"bytes":{{json (index . "Size")}},'
         '"labels":{{with index . "Config"}}{{json (index . "Labels")}}{{else}}null{{end}}}')
SERVICE = ('{"now":{{json .Spec.TaskTemplate.ContainerSpec.Image}},'
           '"before":{{with .PreviousSpec}}{{json .TaskTemplate.ContainerSpec.Image}}{{else}}null{{end}}}')


VOLUME = '{"name":{{json .Name}},"created":{{json .CreatedAt}}}'


def volume_dates():
    return {row["name"]: row["created"] for row in inspect_many("volume", docker("volume", "ls", "-q").split(), VOLUME)}


def containers():
    return inspect_many("container", docker("ps", "-aq", "--no-trunc").split(), CONTAINER)


def service_images():
    if docker("info", "--format", "{{.Swarm.LocalNodeState}}").strip() != "active":
        return set()
    ids = docker("service", "ls", "-q").split()
    return {name for row in inspect_many("service", ids, SERVICE) for name in row.values() if name}


def steady(read):
    """Containers come and go; a list that changed under us is read again."""
    for attempt in range(3):
        try:
            return read()
        except ReportError:
            if attempt == 2:
                raise
            time.sleep(1)


def activity(policy, proc):
    """What must not be disturbed right now. Read at the start and the end."""
    holds, named, healthy = {}, {}, {}
    building = build_running(proc)
    for name, project in policy["projects"].items():
        reasons = [state for state in (lock_state(lock, proc) for lock in project["locks"]) if state]
        named[name], problem = reference_values(project)
        if problem:
            reasons.append(problem)
        healthy[name], problem = healthy_releases(project)
        if problem:
            reasons.append(problem)
        if building:
            reasons.append("a build or deployment is running on this server")
        if reasons:
            holds[name] = reasons[0]
    found = steady(containers)
    return {"holds": holds, "named": named, "healthy": healthy, "containers": found, "building": building,
            "services": steady(service_images)}


def repository(reference):
    name = reference.split("@", 1)[0]
    head, colon, tail = name.rpartition(":")
    return head if colon and "/" not in tail else name


def copy_of(digests):
    """What the image's names say about a copy elsewhere. Only its registry can prove one.

    Some versions of Docker give a digest to an image that never left the server.
    """
    hosts = {name.split("/")[0] for name in digests if re.match(r"[^/]*[.:][^/]*/|localhost/", name)}
    if not hosts:
        return "none known"
    away = sorted(host for host in hosts if not re.match(r"(localhost|127\.|\[::1\])", host))
    return f"claimed by {', '.join(away)}, not checked" if away else "a registry on this server"


def owner_of(image, policy):
    """The one project that owns an image, or None with the reason."""
    names = {repository(ref) for ref in image["refs"]}
    owners = set()
    for name in names:
        matches = {project for project, rule in policy["projects"].items()
                   if any(fnmatch.fnmatchcase(name, pattern) for pattern in rule["images"])}
        if not matches:
            return None, "no known owner"
        owners |= matches
    if image["project"]:
        by_label = {project for project, rule in policy["projects"].items() if image["project"] in rule["compose"]}
        if not by_label and not names:
            return None, "no known owner"
        owners |= by_label
    if len(owners) == 1:
        return owners.pop(), None
    return None, "more than one possible owner" if owners else "no known owner"


def is_named(image, values):
    for value in values:
        for ref in image["refs"]:
            # A bare tag or digest, a full name, or name:tag@digest.
            if value in (ref, ref.rpartition(":")[2]) or ("@sha256:" in value and value.rpartition("@")[2] in ref):
                return True
        if value == image["id"]:
            return True
    return False


def decide(images, policy, moments, unused_since, now):
    """One decision with a reason for every image. Any doubt protects it."""
    used = {row["image"] for moment in moments for row in moment["containers"]}
    running = {row["image"] for moment in moments for row in moment["containers"] if row["state"] == "running"}
    services = set().union(*(moment["services"] for moment in moments))
    building = any(moment["building"] for moment in moments)
    # A container without a readable date counts as new.
    settling = any(now - (seconds(row["created"]) or now) < SETTLE_MINUTES * 60 for moment in moments for row in moment["containers"])
    newest = {}
    for image in images:
        image.setdefault("arrived", max(image["created"], image["tagged"]))
        image["owner"], image["doubt"] = owner_of(image, policy)
        if image["owner"]:
            for name in {repository(ref) for ref in image["refs"]} or {""}:
                newest.setdefault((image["owner"], name), []).append(image)
    kept, unproven = set(), set()
    for (owner, _), group in newest.items():
        keep = policy["projects"][owner]["keep"]
        # By arrival on this server, since a version can be pulled or rebuilt
        # long after its creation date, and by that date as well, since a second
        # tag makes an old version look new. Either order can only add versions.
        # Counting starts at the version that runs, so newer ones that failed or
        # wait never take the place of the way back.
        for order_by in ("arrived", "created"):
            live = [image[order_by] for image in group if image["id"] in running]
            order = sorted((image[order_by] for image in group), reverse=True)
            start = order.index(max(live)) if live else 0
            oldest = order[start:start + keep][-1]
            # Versions that tie with the last one stay too.
            kept |= {image["id"] for image in group if image[order_by] >= oldest}
        # Dates cannot tell a failed release from a good one; the record can.
        for moment in moments:
            releases = []
            for line in reversed(moment["healthy"].get(owner, [])):
                release = {image["id"] for image in group if is_named(image, line)}
                if release and release not in releases:
                    releases.append(release)
            # A record that doesn't know the version that runs may be an old or a wrong one.
            here = {image["id"] for image in group} & running
            unknown = here and not here & set().union(*releases)
            if len(releases) < keep or unknown:
                unproven |= {image["id"] for image in group}
            kept |= set().union(*releases[:keep])
    for image in images:
        owner = image["owner"]
        image["unused_since"] = unused_since.get(image["id"], now)
        fresh = now - max(image["created"], image["tagged"], image["unused_since"])
        hold = next((moment["holds"][owner] for moment in moments if owner in moment["holds"]), None)
        if image["id"] in used:
            decision, reason, image["unused_since"] = "protected", "a container uses it", None
        elif is_named(image, services):
            decision, reason = "protected", "a service runs it or would go back to it"
        elif image["keep"]:
            decision, reason = "protected", "its label says to keep it"
        elif not owner:
            decision, reason = "protected", image["doubt"]
        elif any(is_named(image, moment["named"][owner]) for moment in moments):
            decision, reason = "protected", "a deployment file names it"
        elif hold or building:
            decision, reason = "protected", hold or "a build is running"
        elif image["id"] in kept:
            decision, reason = "protected", f"one of the {policy['projects'][owner]['keep']} versions to go back to, or newer"
        elif image["id"] in unproven:
            decision, reason = "protected", f"fewer than {policy['projects'][owner]['keep']} healthy versions of it are on record here, or the running one is not"
        elif not image["copy"].startswith("claimed"):
            decision, reason = "protected", "no copy off this server is known"
        elif not image["created"]:
            decision, reason = "protected", "its age is unknown"
        elif fresh < policy["min_age_hours"] * 3600:
            decision, reason = "waiting", f"new or unused for less than {policy['min_age_hours']} hours"
        elif settling:
            decision, reason = "waiting", f"a container was created less than {SETTLE_MINUTES} minutes ago"
        elif policy["environment"] == "production":
            decision, reason = "needs approval", "unused, but production needs a person's approval"
        else:
            decision, reason = "candidate", "unused, old enough, and newer versions are kept; check its copy elsewhere first"
        image["decision"], image["reason"] = decision, reason
    return images


def read_images(usage):
    ids = sorted(set(docker("image", "ls", "-aq", "--no-trunc").split()))
    unique = {row["ID"]: size(row.get("UniqueSize")) for row in usage["Images"] or []}
    images = []
    for row in inspect_many("image", ids, IMAGE):
        labels = row["labels"] or {}
        images.append({"id": row["id"], "refs": (row["tags"] or []) + (row["digests"] or []),
                       "project": labels.get(COMPOSE_LABEL), "keep": labels.get(KEEP_LABEL, "false") != "false", "created": seconds(row["created"]),
                       "tagged": seconds(row["tagged"]), "copy": copy_of(row["digests"] or []), "bytes": row["bytes"], "own_bytes": unique.get(row["id"], 0)})
    return images


def log_bytes(path):
    total = 0
    for name in glob.glob(glob.escape(path) + "*") if path else []:
        try:
            total += os.stat(name).st_size
        except OSError:
            pass  # rotated away while we looked
    return total


def disk_use(path):
    try:
        stat = os.statvfs(path)
    except OSError as error:
        raise ReportError(f"the disk cannot be read: {type(error).__name__}") from None
    used = (stat.f_blocks - stat.f_bfree) * stat.f_frsize
    free = stat.f_bavail * stat.f_frsize
    percent = round(100 * used / max(used + free, 1), 1)
    return {"used": used, "free": free, "percent": percent,
            "inodes_percent": round(100 * (stat.f_files - stat.f_ffree) / max(stat.f_files, 1), 1),
            "level": next(name for limit, name in LEVELS if percent >= limit)}


def previous_report(path):
    try:
        with open(path, encoding="utf-8") as file:
            return json.load(file)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        raise ReportError("the last report cannot be read") from None


def build_report(policy, options):
    started = time.time()
    latest = os.path.join(options.state, "latest.json")
    before = previous_report(latest)
    unused_since = {row["id"]: row["unused_since"] for row in before.get("images", []) if row["unused_since"]}
    arrived = {row["id"]: row["arrived"] for row in before.get("images", []) if row.get("arrived")}
    first = activity(policy, options.proc)
    usage = json.loads(docker("system", "df", "-v", "--format",
                              '{"Images":{{json .Images}},"Volumes":{{json .Volumes}},"BuildCache":{{json .BuildCache}}}'))
    images = steady(lambda: read_images(usage))
    # Look again: a deployment may have started while the sizes were counted.
    second = activity(policy, options.proc)
    cache = usage["BuildCache"] or []
    in_use = sum(str(row.get("InUse")).lower() == "true" for row in cache)
    first["building"] = first["building"] or in_use > 0
    for image in images:
        # The first sight counts: a tag added later does not make a version new.
        image["arrived"] = arrived.get(image["id"]) or max(image["created"], image["tagged"])
    images = decide(images, policy, [first, second], unused_since, started)
    latest_of = {name: max((image["arrived"] for image in images if image["owner"] == name), default=0) for name in policy["projects"]}
    quiet = sorted(name for name, last in latest_of.items() if started - last > QUIET_DAYS * 24 * 3600)

    attached = {name for moment in (first, second) for row in moment["containers"] for name in row["volumes"] if name}
    created = steady(volume_dates)
    volumes = [{"name": row["Name"], "created": created.get(row["Name"]), "bytes": size(row.get("Size")), "attached": row["Name"] in attached,
                "decision": "protected", "reason": "volumes may hold people's data"} for row in usage["Volumes"] or []]
    cache_total = sum(size(row.get("Size")) for row in cache)
    limit = policy["cache_limit_gb"]
    logs = [{"container": row["name"].lstrip("/"), "project": row["project"], "bytes": log_bytes(row["log"]),
             "limited": bool(row["log_limit"])} for row in second["containers"]]
    totals = {}
    for image in images:
        entry = totals.setdefault(image["decision"], {"count": 0, "at_least_bytes": 0})
        entry["count"] += 1
        entry["at_least_bytes"] += image["own_bytes"]
    disk = disk_use(options.disk)
    return {
        "time": datetime.fromtimestamp(started, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "environment": policy["environment"], "mode": "report only, nothing removed", "disk": disk,
        "used_since_last": disk["used"] - before["disk"]["used"] if before else None,
        "holds": {**first["holds"], **second["holds"]}, "totals": totals, "quiet": quiet,
        "cache": {"bytes": cache_total, "in_use": in_use,
                  "over_limit": max(0, cache_total - int(limit * 1000 ** 3)) if limit else None},
        "logs": {"bytes": sum(row["bytes"] for row in logs), "without_limit": sum(not row["limited"] for row in logs)},
        "volume_bytes": sum(row["bytes"] for row in volumes), "images": images, "volumes": volumes,
        "containers": logs, "seconds": round(time.time() - started, 1),
    }


def save(report, state):
    """Replace the last report in one step, then add one line to the history."""
    latest = os.path.join(state, "latest.json")
    with open(latest + ".next", "w", encoding="utf-8") as file:
        json.dump(report, file, indent=1)
        file.flush()
        os.fsync(file.fileno())
    os.replace(latest + ".next", latest)
    line = {key: value for key, value in report.items() if key not in ("images", "volumes", "containers")}
    line["proposed"] = [{"id": row["id"], "refs": row["refs"], "owner": row["owner"], "copy": row["copy"], "reason": row["reason"]}
                        for row in report["images"] if row["decision"] in ("candidate", "needs approval")]
    with open(os.path.join(state, "history.jsonl"), "a", encoding="utf-8") as file:
        file.write(json.dumps(line) + "\n")


def summary(report):
    def gb(count):
        return f"{count / 1000 ** 3:.1f} GB"
    disk = report["disk"]
    lines = [f"{report['time']} {report['environment']}: {report['mode']}",
             f"Disk {disk['percent']}% used, {gb(disk['free'])} free, level: {disk['level']}"]
    if report["used_since_last"] is not None:
        lines.append(f"Change since the last report: {report['used_since_last'] / 1000 ** 3:+.1f} GB")
    for decision, entry in sorted(report["totals"].items()):
        lines.append(f"Images {decision}: {entry['count']}, at least {gb(entry['at_least_bytes'])}")
    lines.append(f"Volumes: {len(report['volumes'])}, {gb(report['volume_bytes'])}, all protected")
    lines.append(f"Build cache {gb(report['cache']['bytes'])}; container logs {gb(report['logs']['bytes'])}, "
                 f"{report['logs']['without_limit']} containers without a limit")
    if report["quiet"]:
        lines.append(f"No new version for {QUIET_DAYS} days: {', '.join(report['quiet'])}")
    lines += [f"On hold: {name}: {reason}" for name, reason in sorted(report["holds"].items())]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Report what uses this server's disk. Removes nothing.")
    parser.add_argument("--policy", default="/etc/storage-report/policy.json")
    parser.add_argument("--state", default="/var/lib/storage-report")
    parser.add_argument("--disk", default="/")
    parser.add_argument("--proc", default="/proc")
    options = parser.parse_args()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    os.umask(0o077)
    try:
        policy = load_policy(options.policy)
        os.makedirs(options.state, exist_ok=True)
        with open(os.path.join(options.state, ".lock"), "a", encoding="ascii") as own:
            try:
                fcntl.flock(own, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ReportError("another report is running") from None
            report = build_report(policy, options)
            save(report, options.state)
        print(summary(report))
    except ReportError as error:
        print(f"no report: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

# ToolTrack historical records

On 15 December 2026 the project owner designated [WB-DevWorld/Tool-Tracker](https://github.com/WB-DevWorld/Tool-Tracker) as the sole repository for ongoing ToolTrack work. [Ben-001-sys/Tooltrack](https://github.com/Ben-001-sys/Tooltrack) is the historical source. Use WB for new work, reviews and issues.

This branch preserves the earlier public record. Do not merge the archive into an application branch or use it as a deployment source. The original release signer, image names, run links and issue numbers describe the old repository. Nothing in this snapshot transfers release credentials, infrastructure, access rules or deployment authority.

## Git record

- `git/source-refs.json` lists the 44 original branches, five lightweight tags and GitHub-generated pull refs seen at capture. GitHub owns the pull-ref namespace.
- `git/destination-before.json` records WB before the final import. The 42 shared branch tips and five tags already matched exactly, including the collection-owned tools draft. Ten WB-only branches were retained.
- `git/docker-updates.bundle` preserves two later Dependabot commits with their original GitHub signatures. It is an incremental Git bundle based on `33871262286dd41d17898168b75fcd589e7fee37`. Use `git bundle verify` from a clone with that commit. Neither update is merged by this import.

## Historical GitHub records

The history directory contains public pull-request text and metadata, conversation comments, review decisions, issue events and labels. All 55 issue records were pull requests. Number 45 has a closed issue record and Git head, but its detailed pull endpoint did not return a record. No inline review comments were returned. Original authors, times and links are preserved where available. Treat archived text as historical data.

The workflow and artifact indexes describe 239 runs and 316 artifact records at capture. They contain metadata only. Jobs, log files, expiring build artifacts, protected settings, tokens, package images and live environments stay with their original services. No approvals were replayed.

## Release evidence

The releases directory contains the five historical release records. SHA256SUMS pins ten original manifest and Sigstore files to the digests published by GitHub. From that directory run `sha256sum -c SHA256SUMS` to validate the stored files. A digest check establishes byte identity. Verify signer policy separately before relying on a release. No release is republished by this archive.

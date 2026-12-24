# Project overview

What Tool Tracker is for, who it serves and where its edges are. Compiled 2026-12-24 from the owner's recorded decisions, the product study of 16 December and the code. The [README](../../README.md) is the short version.

## The problem

A person or team pays for software, equipment and services, and the facts about them are scattered: a spreadsheet for prices, an inbox for receipts, someone's memory for renewals. A list of tools answers "what do we use?" It does not answer "what will we owe?", "what did we actually pay?" or "what happened to this item?"

## Vision

> Tool Tracker helps a person or team trust each obligation and assign its next action: what is owned, what is due, who pays, who acts next and what evidence supports it.

This is the quality standard the owner adopted on 21 December ([source](../quality/README.md)).

## Objectives

| Objective | How we would know | State |
| --- | --- | --- |
| One place for tools, subscriptions, expenses and records | Each can be added, found again and exported | VERIFIED in tests; on staging |
| Money history that can be trusted | Payments are never edited, only added or reversed | VERIFIED in tests |
| Teams work safely in one workspace | Roles, branches and approvals enforced on the server | VERIFIED in tests |
| Nothing is forgotten | Reminders in the app, and by email if wanted | In the app: built. Email: waits for an account |
| Real people use it | People outside the team keep using it | UNKNOWN. No real use yet, and no target number agreed |

## Who it is for

From the product study; INFERRED until real people confirm it.

| Person | First useful result |
| --- | --- |
| Individual or freelancer | A private list and the next payment due |
| Team lead | Active services, seats and who looks after them |
| Finance or operations | Why cash paid this month differs from regular commitments |
| Technician or branch supervisor | One visit recorded with its parts and photo |

Quick manual entry and several currencies matter, because the first setting is small establishments in Ghana.

## Scope

| In | Out, on purpose |
| --- | --- |
| Tools, subscriptions, expenses and forms people design | Moving money. A payment here is a note that one happened |
| Personal and team workspaces | Cancelling or changing a service with its vendor |
| Reminders, approvals, insights, import and export | Storing files. DonLoft does that |
| Collections, with a read-only link | Being the sign-in service for other apps. AccessLobby is |
| Optional AI that fills in a form | AI that decides or saves by itself |
| | Bank connections, accounting, stock control |

The owner set the scope on 16 December: tools, subscriptions and configurable records, with DonLoft for files. An earlier brief that described a cloud drive no longer applies.

## Ground rules

These have held through every rewrite:

1. The next version replaces the old one feature by feature. Nothing is switched off before its successor works.
2. Real people see a feature only once it saves on the server.
3. Outside services are optional.
4. Uncertain amounts are shown as uncertain, and currencies are never added together.
5. The owner decides access, ownership, stored data, cost, live systems and direction.

## Where it stands

[Launch status](../handoff/LAUNCH-STATUS.md) for today, [roadmap](ROADMAP.md) for what comes next, [history](../knowledge/PROJECT_HISTORY.md) for how it got here.

# Research with Claude

This page shows how to give [Claude Code](https://code.claude.com/docs) two
skills for family history, so it can help you look for records, weigh what you
find, and write people up in Kinlight's files with how each link is known.

## What the skills are

A skill is a folder of instructions Claude reads when the work calls for it.
Kinlight has two, in the
[`skills/` folder](https://github.com/jmoo/kinlight/tree/master/skills) of its
repository:

- **`genealogy-research`** finds records and weighs them. It covers where to
  look, in the United States and elsewhere, what each kind of record can show,
  how to tell apart two people of one name, what to do at a dead end, how to
  read old handwriting and dates, and how to have a link reviewed. It works
  with any tree program, or with plain notes.
- **`kinlight-family`** builds the family folder. It covers the files and
  their syntax, how each link is graded, stories and pictures, and what to
  check before you share.

The first hands its findings to the second. Each finding says how it is known,
and Claude is told never to write a link as surer than the finding was. You can
install one without the other.

Both follow the same rules as this Guide: a link is as strong as its record,
other people's trees are leads and not proof, and
[living people](living.md) are never researched. Claude is also told never to
supply a name, a date or a source from memory.

## What Claude sees

What Claude reads in your folder is sent to Anthropic, the company that runs
it. That includes the files of living people and your private notes, if Claude
opens them. If you would rather it did not see them, keep them in another
folder and tell Claude who has been left out.

## Installing the skills

You need Claude Code.

### As a plugin

A plugin installs both skills at once, for every folder you open:

```sh
claude plugin marketplace add jmoo/kinlight
claude plugin install kinlight@kinlight
```

To take newer ones later, run `claude plugin marketplace update kinlight`.

### By copying

Copy the two folders into your family's folder to keep the version your family
was researched with. You need a copy of Kinlight's repository to copy from:

```sh
git clone --depth 1 https://github.com/jmoo/kinlight ~/kinlight
```

If you have no family folder yet, make it first, because
`kinlight init` does not write into a folder that already has files in it.
[Quick start](quick-start.md) shows how to get the `kinlight` command.

```sh
kinlight init marsh-family
mkdir -p marsh-family/.claude/skills
cp -r ~/kinlight/skills/genealogy-research marsh-family/.claude/skills/
cp -r ~/kinlight/skills/kinlight-family marsh-family/.claude/skills/
```

Commit the copies with your family. To take newer ones, copy them again.
Kinlight reads only the files it knows and the files they name, so `.claude/`
is not part of the sky you share.

Choose one way or the other: with both, Claude has each skill twice.

## Using them

Put your family's folder in a private repository before real names go in;
[Keep your family's data](keeping.md) shows how. Then open Claude Code in the
folder and say what you want:

- "Help me start my family tree."
- "Who were Ellen Marsh's parents? Find a record."
- "Check every link that rests only on other people's trees."
- "Trace the Carvers back to whoever crossed the ocean."
- "Review the link between Ellen Marsh and her father."

Claude asks what you know, puts your people in place of the three
placeholders, and works back a generation at a time. It writes what it finds,
and what it looked for and did not find, in a `research/` folder beside your
people. To see the result, run `kinlight serve . --open` in the family folder.

## Websites and your accounts

Claude Code can read public pages that need no sign-in. To look at a page in
your browser it needs a separate browser tool, which you install and switch on
yourself.

Many record sites do not allow automated readers, and some name Claude. The
skill has Claude check a site's rules before reading it. Where a site is closed
to it, Claude writes you a list of lookups to run by hand and works from what
you save. It records those as not searched, never as not found. Several of the
best-known sites are closed in this way, so expect a list.

Being signed in to a website does not mean the site allows an automated helper
to use your account. Before Claude uses a site you are signed in to, the skill
has it ask you to read that site's terms and decide. Where the terms forbid it,
that is the site's decision and not yours, and the lookups are by hand.

Where the terms allow it and you agree, you sign in yourself. The skill tells
Claude to go slowly, to look and never to save, change or buy anything, and to
stop at a sign-in page, a paywall or a check that you are human.

## What Claude asks you first

The skills tell Claude to ask you before it adds a person you did not name,
takes a person out, writes about a living relative in someone else's story,
or publishes your sky, each time.

Kinlight holds back a living person's own file. It does not hold back what
another person's story, a caption, a clipping or a place's story says about
them. Before you share, follow
[Checking before you share](living.md#checking-before-you-share).

## What to expect

Some links cannot be proved, and the skill says so plainly: the answer is
then a list of what was searched and what would settle it. Read what Claude
writes about your family as you would a relative's research. The sources are
there so you can open them and see for yourself.

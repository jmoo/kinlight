# Templates

Copy what you need and leave out the rest. A small question needs a log line
and a findings block; the case file is for the hard ones. The people here are
invented.

## Contents

- [The research folder](#the-research-folder)
- [The search log](#the-search-log)
- [The gathering list](#the-gathering-list)
- [A case file](#a-case-file)
- [A line's note](#a-lines-note)
- [A place note](#a-place-note)
- [A same-name table](#a-same-name-table)
- [A citation](#a-citation)
- [Findings](#findings)
- [A letter to an archive](#a-letter-to-an-archive)

## The research folder

Use the family's own layout if there is one. Otherwise:

```text
research/
├── Gathering List.md    lookups one record would settle, by where the record is
├── Open Questions.md    decisions for the family, and conflicts not resolved
├── Search Log.md        every search, found or not
├── lines/               one note per family line: what is proved, what is not
├── cases/               one file per hard question
├── places/              one note per county, parish or town
├── log/                 dated work, one file per day
├── agents/              one note per sub agent, per wave
├── originals/           full-size scans and photographs as received
└── family/              what relatives told you, in their words
```

- **What is true now** goes in the line's note. **What happened today** goes
  in `log/`.
- `family/` holds what a relative told you, with the date. Stories about
  living people stay there and go nowhere else.
- Keep the folder private. It names living people and holds pictures you may
  not have the right to share.

## The search log

One row for each search, including the empty ones.

| Date | Question | Collection, and where | Names tried | Places and years | Seen as | Part covered | Result | Next |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-03-14 | Ellen Carver's baptism | Port Ellis parish register, county record office website | Carver, Carvar, Karver | Port Ellis, 1870 to 1874 | Index only | All five years; 1873 has a gap from May to July | Nothing. Test search for a known 1871 baptism came up | Ask the record office for the images |
| 2026-03-14 | Ellen Carver's parents | Gravestone site | | | | None | Not searched: closed to agents | On the gathering list |

**Result** is one of: found, nothing, or not searched and why.
[When you find nothing](methods.md#when-you-find-nothing) says what an empty
result can show.

## The gathering list

Questions one record would settle, grouped by where the record is: each
website, each courthouse, each relative. One sitting then sweeps them all.
Write each line so the owner can run it by hand:

```markdown
## Port Ellis record office (by hand)
- [ ] Baptism of Ellen Carver, June 1872 to December 1873, St Peter's.
      Try Carver, Carvar, Karver. Save the whole page, and note both parents.
      Settles: who her mother was.
```

Remove a line when it is answered.

## A case file

For a question one sitting will not settle. Keep it to a page, and keep the
top current, so a new session can begin from it.

```markdown
# Who were the parents of Ellen Carver (born 1872)?

**Where it stands:** father on record; mother open. 2026-03-14
**Next step:** read the 1872 baptisms at Port Ellis. (One step only.)

## Known
- Married Thomas Marsh in 1891; father named as William Carver, mariner
  (marriage register, St Michael's, Thornbury, entry 41, image read).

## Candidates for her mother
1. Sarah, William's wife in the 1881 census.
2. An earlier wife of William, who died before 1881.
3. Someone not yet found.

## What would tell them apart
- Ellen's baptism names both parents.
- William's marriage to Sarah: before 1872 favors 1, after it favors 2.

## Where to look, best first
1. Port Ellis baptisms, 1872 to 1873.
2. Marriages of a William Carver, Port Ellis and the next parishes, 1865 to
   1881.
3. Burials of a Mrs. Carver, Port Ellis, 1872 to 1881.

## Stop, or widen
- Stop when a record names her mother and nothing contradicts it.
- If all three are read and silent, widen to the brothers' and sisters'
  baptisms. If those are silent, park it.
```

Always keep "someone not yet found" as a candidate.

## A line's note

One per family line. It holds the current state.

```markdown
# Carver

## Proved
- Ellen Carver (1872–1950) is the daughter of William Carver: marriage
  register, St Michael's, Thornbury, 1891, entry 41 (image read).

## Not proved
- Ellen's mother. The 1881 census has Sarah as William's wife; no record
  names her as Ellen's mother. The baptism would.

## Conflicts
- Ellen's birth year: 1872 in the family Bible, 1873 or 1874 by her age, 7,
  in the 1881 census. Followed the Bible, written within the year; a census
  age is whatever the household said.

## Leads
- An index has a William Carver, mariner, with a wife Sarah at Port Ellis
  in the 1871 census. Read the image.

## First in each place
| Place | Who | Year | Record |
| --- | --- | --- | --- |
| Port Ellis | William Carver | 1881 | Census |
```

## A place note

```markdown
# Port Ellis

- **Formed:** which year, from what; what was cut from it later.
- **Records:** baptisms, marriages, burials, wills, deeds, tax. For each: the
  first year, who kept it, where it is now, images or index.
- **Lost:** what, when, and which copies survive elsewhere.
- **Churches:** which, from when, and where their books are.
- **Next door:** the places people married and traded in.
- **Checked:** the date, and where each fact above was read.
```

## A same-name table

Start from a record that can only be one of them. Tie the rest to it by land,
wife, trade, neighbors or signature.

| Year | Place | Record | Detail that identifies him | Whose |
| --- | --- | --- | --- | --- |
| 1868 | Port Ellis | Marriage | Mariner; wife Sarah; signs | A |
| 1870 | Port Ellis | Lease | Mariner; signs, same hand | A |
| 1871 | Port Ellis | Census | Carter; wife Ann | B |
| 1874 | Port Ellis | Tax list | Name only | Undecided |

Leave rows undecided. A table with no undecided rows has usually been forced.

## A citation

Say who made it, what it is, when, where it is held, and where in it the fact
stands. Then say what you saw.

> St Michael's church, Thornbury, marriage register, 1891, entry 41, Marsh and
> Carver; county record office. Image read on the office's website, 14 March
> 2026.

- Name the thing you saw: the register, an image of it, an index, a
  transcript. If a book quotes a register, cite the book and say that it
  quotes the register.
- For a web page, give the address that opens the record, and the date you
  read it.
- If a part is missing, say so. Do not complete a citation from memory.

## Findings

The hand-over to whoever keeps the tree: the owner, another agent, or the
`kinlight-family` skill. One block for each link or fact.

```markdown
### Ellen Carver's father was William Carver
- **Known:** stated in a record
- **Sources:**
  1. Marriage register, St Michael's, Thornbury, 1891, entry 41; county
     record office. Image read. Says: "father William Carver, mariner".
- **Against it:** nothing found.
- **Would overturn it:** a baptism naming another father.
- **Searched without result:** Port Ellis baptisms, 1870 to 1874, index only.
- **Not searched:** gravestone sites, closed to agents.
- **For the owner:** nothing.
```

**Known** is one of these five, and nothing else:

- stated in a record
- stated in print
- inferred from records
- only in trees
- told in the family

If the claim rests on nothing you read, there is no block. It is a lead, and
it goes in the line's note. Whoever takes the block may write the claim as
less certain than it says, and never as more.

## A letter to an archive

Draft it for the owner to send. Never send one yourself.

```text
Dear archivist,

I am looking for the baptism of Ellen Carver at St Peter's, Port Ellis,
between June 1872 and December 1873. Her father was William Carver, a
mariner. The surname may be written Carvar or Karver.

Could you tell me whether the register for those years survives, and what a
search and a copy of the page would cost?

I have already searched the index on your website.

With thanks,
```

One question to a letter. Give the spellings and the years, say what has been
searched, and ask the cost first. Leave out living relatives.

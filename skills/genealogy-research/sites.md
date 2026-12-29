# Sites

Where to look, and how a site lets you look. Read the first section before
you open any site by program: with a fetch tool, a script or a browser you
drive.

## Contents

- [Before you open a site](#before-you-open-a-site)
- [What each site allowed](#what-each-site-allowed)
- [What each site holds](#what-each-site-holds)
- [Data to download](#data-to-download)

## Before you open a site

1. **Read its `robots.txt`**, once, at the root of the address
   (`https://example.org/robots.txt`). Obey the rules for `*` and any rule
   that names you. For Claude the names are `ClaudeBot`, `Claude-User`,
   `Claude-SearchBot`, `Claude-Web` and `anthropic-ai`. Keep to a stated
   delay.
2. **Read its terms** on automated access and AI tools. An open `robots.txt`
   is not permission: a site can leave the file open and forbid automation in
   its terms.
3. **Prefer the official way in.** An API or a published download is made for
   programs. A key belongs to the owner, who asks for it and keeps it out of
   the notes.
4. **Say what you are** if a site asks automated tools to. Never change the
   browser name, or anything else, to get past a refusal.

Then use the site in one of five ways:

| Word | What you do |
| --- | --- |
| **Open** | Read it, one page at a time |
| **Slow** | Read it, keeping to the delay it states |
| **By hand** | Do not open it. Write the lookup on the [gathering list](templates.md#the-gathering-list) for the owner to run |
| **Owner decides** | A site the owner signs in to, where the terms are theirs to read. Do not open it until they have read the terms and said yes; then keep to [agents.md](agents.md#on-a-site-the-person-has-cleared) |
| **Check first** | The file and the terms do not settle it, or were not read. Make the check yourself. If it is still unclear, treat it as by hand |

**A site that closes itself to automated readers is by hand**, by its file,
its terms or a refusal. Record it as "not searched: closed to agents". Never
write "not found": nobody has looked.

**A site the owner signs in to is the owner's to decide**, unless its terms
forbid AI tools or automated access outright. Its `robots.txt` speaks to
programs that fetch pages on their own; the terms speak to the account holder.
The owner reads them and decides whether an agent may work in their signed-in
browser, at a person's pace. Until they have, the site is by hand.

**The owner cannot wave a site's terms away.** Where the terms forbid AI tools
or automated access outright, the lookup is by hand, whatever the owner
prefers and whoever pays for the account. For a signed-in site whose terms
leave room, see [agents.md](agents.md#before-an-agent-uses-a-signed-in-site).

**When a site refuses you**, with a block page, a human check, or an answer
such as 403 or 429, stop using it. Do not try another tool or address. Ask
the owner to open the page, or use another source, and note the refusal in
the search log so that the next pass does not try again.

Do not recommend a connector or tool that works by borrowing the owner's
signed-in browser session to read a site in bulk.

## What each site allowed

Checked on 28 December 2026. Files and terms change: use this to plan, and
make the check above before you rely on a row. "File" means `robots.txt`.
Terms were read only where the row says so. "Open" and "Slow" elsewhere rest
on the file alone, and reading the terms is still yours to do.

### United States and general

| Site | Way in | What was seen |
| --- | --- | --- |
| Internet Archive | Open | The file closes only two administrative folders. Its page for bots asks a tool to name itself and its AI model, and to stop when told "too many requests" |
| Library of Congress, with Chronicling America | Slow, 5 seconds | The file closes the general search address. The API allows 20 requests a minute, blocks for an hour above that, and warns that human checks can appear |
| archives.gov guides | Slow, 10 seconds | File |
| National Archives Catalog | By hand, or by API | The file closes the whole site. The API needs a key and allows 10,000 queries a month |
| 1950 census, National Archives | Slow, 1 second | File |
| Bureau of Land Management land patents | Open | File |
| Revolutionary War pension transcriptions, revwarapps.org | Slow, 10 seconds | The file closes `/cgi-bin/`, so a search there is by hand |
| Atlas of Historical County Boundaries, Newberry Library | Check first | No file. The whole atlas can be downloaded by the owner |
| USGenWeb | Check first | No file. Its archives site did not answer |
| FamilySearch records and tree | Owner decides | The file closes record pages and search results to programs that fetch on their own. The terms page refused an automated request, so only the owner can read it. Until they have decided, by hand |
| FamilySearch Research Wiki | Check first | The file allows articles. An automated request met a human check |
| Find a Grave, BillionGraves | By hand | The file closes the whole site to Claude by name |
| Newspapers.com | By hand | The file closes the whole site to Claude by name |
| NewspaperArchive | By hand | The file admits AI readers but closes search addresses, and the terms page refused an automated request |
| GenealogyBank | By hand | The file closes document pages and search |
| Ancestry, Fold3, Findmypast | By hand | Refused an automated request |
| MyHeritage | By hand | The file closes its family trees to Claude, and the terms page refused an automated request |
| HathiTrust | By hand | Refused an automated request |
| Google Books, WorldCat | By hand | The files close search |
| WikiTree | By hand | Answered an automated request with a check |
| Wikimedia Commons | Open | The file closes scripts and special pages, not the pages for each picture |
| OpenStreetMap | By hand | The file closes search and object pages |

### Elsewhere

| Site | Way in | What was seen |
| --- | --- | --- |
| FreeBMD | By hand | Terms: access "only permitted manually via the search page" |
| FreeCEN, FreeREG | Check first | Sister projects of FreeBMD. Their files do not name Claude |
| General Register Office, England and Wales | Check first | No file found |
| The National Archives, United Kingdom, catalog | Check first | Did not answer that day |
| ScotlandsPeople | By hand | Terms bar robots and other automatic tools from downloading its content |
| National Records of Scotland | Check first | The file closes its search page |
| National Archives of Ireland | Open | File |
| National Library of Ireland parish registers | By hand | The file closes the whole site to Claude by name |
| IrishGenealogy.ie | By hand | Refused an automated request |
| Public Record Office of Northern Ireland, on nidirect | Slow, 10 seconds | The file closes search, so a search there is by hand |
| Matricula | By hand | Terms prohibit automated retrieval and name AI agents |
| Archion | By hand | The file closes browsing and the register viewer |
| Meyers Gazetteer, Antenati | By hand | Refused an automated request |
| Open Archives, Netherlands | Open | The file welcomes Claude for lookup and citation, not for training. Its help pages refused an automated request, so stop if it refuses you |
| WieWasWie | By hand | The file closes search |
| Digitalarkivet, Norway | By hand | The file closes the whole site to Claude by name |
| Riksarkivet, Sweden | By hand | Refused an automated request |
| Rigsarkivet, Denmark | Check first | Did not answer that day |
| Geneteka | Slow, 120 seconds | At that pace, by hand is quicker |
| Szukaj w Archiwach | By hand | Refused an automated request |
| JewishGen | Slow, 2 seconds | The file closes one section to Claude |
| Library and Archives Canada | Check first | No file found |
| Trove, Papers Past | By hand | Refused an automated request |

A site that is not listed has not been checked. State, provincial and local
archives each set their own rules.

## What each site holds

Free sites first; a subscription is worth asking for when the free route is
spent. Before you plan a sitting, ask the owner which sites they are signed in
to and whether any subscription is about to lapse. If one is, take the
lookups for that site first. A site's name here says nothing about the county
and decade in hand. For other countries, see [abroad.md](abroad.md).

### Free

| Site | What it holds | Notes |
| --- | --- | --- |
| FamilySearch Research Wiki | For a county, state or country: which records exist, where they are kept, when registration began, what was lost | Start here for a place you do not know |
| FamilySearch (free account) | A very large body of record images: census, vital records, and unindexed county books (deeds, wills, probate, tax) by place in its catalog; full-text search over some of those books | The shared Family Tree there is a tree like any other: leads only. An image may open at home, only at a FamilySearch center or affiliate library, or not at all: the catalog entry says which |
| Atlas of Historical County Boundaries, Newberry Library | Which county a place was in, in a given year | Records made before a county was formed are usually with its parent county |
| National Archives Catalog | Descriptions of federal records, with images for some: military, land, immigration, Freedmen's Bureau | Much is described and not digitized; the entry says where the record is held |
| Internet Archive, HathiTrust, Google Books | County histories, family genealogies, published record abstracts, runs of small newspapers | Search inside the text for a name with a county. Whether a book opens in full depends on the book and the reader's country |
| WorldCat, and the Periodical Source Index (PERSI) | Which libraries hold a book or film; articles in genealogy and local history journals | Finding aids: the item itself is at a library |
| State archives online | Pension and service indexes, land grants and plats, colonial and state records, tax digests, death certificates, photographs | Each state differs; look for a "digital collections" page |
| Bureau of Land Management, General Land Office records | Federal land patents with the survey location | Public-land states only |
| Library of Congress | Chronicling America newspapers, fire insurance maps, photographs, old county maps | Old maps show who lived next to whom |
| State newspaper projects and university digital libraries | Local papers, often the only run of a small-town weekly | Some sit behind a human check: the owner opens them by hand |
| USGenWeb and its archives | Volunteer transcriptions of census, cemeteries, wills, deeds by county | Transcriptions: find the original before you rely on it |
| Find a Grave, BillionGraves | Gravestone photographs and locations | The stone is the record; the memorial text is a lead |
| Pension transcription projects | Typed transcriptions of Revolutionary War pension applications | Check against the file image for anything that matters |
| Published ship and unit histories | What a ship or regiment did, day by day | The unit's history is not the person's: say only what the rolls place them at |
| Wikimedia Commons, archives' and libraries' picture catalogs | Pictures of places, ships, buildings and events | Some are in the public domain, some under a license with conditions, some in copyright: read each item's rights statement |
| OpenStreetMap, old topographic and county maps | Where a church, cemetery, crossroads or land lot is | For placing a life on a map |

### Paid

Each of these holds different places and years. Before the person pays, look
at the site's own list of collections or titles for the county and decade in
hand.

| Site | What it adds |
| --- | --- |
| Ancestry | Wide indexed collections; wills and probate for many states; church books from several countries; city directories; yearbooks; member trees to mine for attached sources |
| Fold3 | Military records: pension files, compiled service records, muster rolls, war diaries, draft cards |
| GenealogyBank, Newspapers.com, NewspaperArchive | Newspapers. Each has titles and years the others lack; check the title list for the town before choosing |
| MyHeritage, Findmypast | Often useful outside the United States: Findmypast for Britain and Ireland, MyHeritage for continental Europe |
| Regional societies | Journals and databases for one region, sometimes with records no general site has |

A public library or a FamilySearch center often gives free access to several
of these on its own computers. Ask before the person pays.

## Data to download

The owner can download these once and let you work from the files. Read the
license on the download page.

- **Atlas of Historical County Boundaries**: United States county lines by
  date, for "which county was this farm in, in 1790?"
- **GeoNames** and **OpenHistoricalMap**: present and past places, with
  coordinates.
- **A GEDCOM file** of the family's own tree, exported by the owner from
  wherever it is kept. It is a list of leads.

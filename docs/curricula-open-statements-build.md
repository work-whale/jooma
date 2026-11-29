# Curricula: open-licence statements, build log

Started 2026-11-28. Follows `docs/curricula-gaps-handover.md` section 3 (open sources). Plan: `C:\Users\kitki\.claude\plans\hey-claude-please-read-swift-thimble-of-e83d4189-08b7-4431-893b-7cb543730ead.md`.

## 1. Owner decisions (2026-11-28)

- Batch 1 = Japan and Taiwan. Opus builds.
- **Official text only.** A statement is the source's own words, never a translation by Jooma. Official English is used where it exists; otherwise the statement is in the source's language, with a note on the card.
- **Core four subjects:** national language, mathematics, science, English as a foreign language.
- Senior high (Japan): the compulsory first courses only, at every senior high age (default from the plan; no objection).

## 2. Japan: Course of Study (MEXT), framework `jp-cos` (BUILT)

### 2.1 Sources

Page: https://www.mext.go.jp/a_menu/shotou/new-cs/1384661.htm, fetched 2026-11-28. Saved in `docs/standards/japan/`:

| File | Document | sha256 |
|---|---|---|
| `mext-cos-01.pdf` | 小学校学習指導要領（平成29年告示） | 6af90f134b243e44f9767c37ee3079fac092883fd6359b836a5733dd25b43902 |
| `mext-cos-02.pdf` | 中学校学習指導要領（平成29年告示） | 42f967302945fd435a383db15e52e0459885b17285bce801feebbed95935debb |
| `mext-cos-03.pdf` | 高等学校学習指導要領（平成30年告示） | 59ef17a825bd11a4fa39ed2cc1f27033c83a95e4e93f0f8a821a65e063bb2512 |

Official English: MEXT's English page (https://www.mext.go.jp/en/policy/education/elsec/title02/detail02/1373859.htm) has the 2017 General Provisions only. Its subject translations are of the 2008 revision, so they were not used. The statements are Japanese.

Licence: MEXT's website usage policy (https://www.mext.go.jp/en/other/title01/detail01/1375290.htm) follows the Government of Japan Standard Terms of Use (Ver. 2.0): commercial use allowed with the source named. An edited work must say it was edited, and pulling items into a list counts as editing. Credit (`app/lib/standards/credits.ts`, stored with the data too): "Course of Study (学習指導要領) for elementary, junior high and senior high schools: Ministry of Education, Culture, Sports, Science and Technology (MEXT), https://www.mext.go.jp/a_menu/shotou/new-cs/1384661.htm. Statements are excerpts from the official Japanese text, edited by Jooma into a list. Used under the Government of Japan Standard Terms of Use (Ver. 2.0)."

### 2.2 What a statement is

A leaf of the numbered content list under "２ 内容" (items ア, （ア）, ㋐ nested by indent), per grade or band. Left out: goals (１ 目標), lead-ins that only introduce a list, example language activities (言語活動) and the situations and functions lists of the English sections, 〔数学的活動〕, 〔用語・記号〕, handling notes (内容の取扱い), and the planning section. A first line of 20 characters or fewer over more lines is a title ("光の反射・屈折", "数と式") and is joined to its description with "："; a first-level title becomes part of the strand.

- `subject`: English label (Japanese, Mathematics, Science, English): the topic matcher reads it.
- `strand`: the source's own heading (`Ａ 数と計算`, `第１分野 身近な物理現象`, `数学Ⅰ 数と式`, `外国語活動 〔知識及び技能〕 ...`).
- Ages: Elementary N = N + 5, Junior High N = N + 11; bands (第１学年及び第２学年) take both ages; junior high science and English, and every senior high course, take all three ages of their school. The same item in two grades is one statement with both ages.
- Ids: `jp-cos-` + the first 10 hex digits of sha1(stage|subject|strand|text). No codes in the source.

Parts read (PDF pages): elementary 国語 30 to 47, 算数 66 to 95, 理科 96 to 113, 外国語 158 to 166 (Elementary 5 and 6), 外国語活動 175 to 180 (Elementary 3 and 4); junior high 国語 31 to 42, 数学 67 to 79, 理科 80 to 100, 外国語 146 to 155; senior high 現代の国語 and 言語文化 35 to 40, 数学Ⅰ 93 to 95, 科学と人間生活 and the four 基礎 courses 105 to 131, 英語コミュニケーションⅠ 165 to 169.

### 2.3 What the PDFs do, and what the builder does about it

`scripts/build-asia-standards.mjs --country=japan` reads text items with their positions (unpdf):

- **Furigana** is 5.5 pt over the 11 pt text: dropped. **Superscripts** (cm², x², aⁿ) are 6.4 to 7.1 pt, raised a few points: written as ², ³, ⁿ.
- **The text block moves** from page to page: each page is shifted so the right edge most long lines end at is fixed, so indents compare across a page turn.
- **Senior high** is set larger on a wider page; its handling notes are 8.5 pt (dropped); its ㋐ is a circle (a control character) with a small ア inside, rebuilt as ㋐; some items carry stray control characters.
- **Headings set in a font with no Unicode map** (for example "第３ 指導計画の作成と内容の取扱い") are not in the text at all, in pdf.js or poppler. The content stops on the planning section's first line instead ("１ 指導計画の作成に当たっては").
- **Fractions are pictures.** A gap in a mathematics line is marked and must be filled from `JP_FIX` (the statement as read, with each gap shown as [?], and as printed), or the build stops. Read off the rendered pages on 2026-11-28:

| PDF page | As printed |
|---|---|
| 01 p70 | 1/2，1/3など簡単な分数について知ること。 |
| 01 p73 | ... 1000 倍，1/10の大きさの数 ... |
| 01 p75 (two) | ... 小数の表し方及び1/10の位 ...; 1/10の位までの小数の加法及び減法 ... |
| 01 p80 | 四則の混合した式や（ ）を用いた式 ... (spacing, not a picture) |
| 01 p85 | ... 1000 倍，1/10，1/100などの大きさの数 ... |
| 02 p76 | 円周角と中心角の関係 ... (blank space in the print) |

- Outside mathematics a gap is table or list spacing and becomes a space. One em dash in the source (島弧-海溝系, 地学基礎) is written as a hyphen (brand rule, as the UK builder does).

### 2.4 Counts (pinned in `tests/unit/asia-standards.spec.ts`)

865 statements, 42 KB gzipped (one on-demand chunk). Per age:

| Subject | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 to 17 |
|---|---|---|---|---|---|---|---|---|---|---|
| Japanese | 31 | 31 | 33 | 33 | 35 | 35 | 28 | 28 | 25 | 41 |
| Mathematics | 25 | 30 | 42 | 49 | 43 | 27 | 34 | 30 | 34 | 25 |
| Science | | | 23 | 25 | 24 | 31 | 85 | 85 | 85 | 74 |
| English | | | 6 | 6 | 14 | 14 | 14 | 14 | 14 | 14 |

### 2.5 App changes

- `FrameworkId` gains `jp-cos`; `FRAMEWORK_NAME` "Course of Study (MEXT)", `FRAMEWORK_AGES` 6 to 17, loader, `FRAMEWORK_PERMITTED` (licence note), `FRAMEWORK_CREDIT`, `/terms` section 13.
- `FRAMEWORK_LANGUAGE_NOTE` (new, `credits.ts`): the card shows "Statements are shown in Japanese, as MEXT publishes them. Your resource is still written in the language you choose."
- `japan` gets `alignment: { frameworks: ["jp-cos"], adapted: false }`; provenance updated.
- Prompt (`curriculumPromptBlock`): when a statement is in Chinese characters, kana or hangul, one fixed line follows the list: use the statements for content and level only, write the whole output in the output language, and translate any of their terms. No language is named (the batch A lesson: the curriculum block comes late, and a language named there pulls the output into it). English statements get no line, so every other curriculum's prompt is unchanged.
- Topic matcher: "Japanese", "kokugo" and 国語 pick Japan's Japanese (in England "Japanese" still means modern languages); 算数, 数学, 理科 and 英語 pick their subjects.

### 2.6 Tests

- Unit `tests/unit/asia-standards.spec.ts` (21): ids, shape, pinned counts, six statements word for word with strand and ages, the pictures written in, what must never be a statement (lead-ins, goals, activities, furigana, advanced courses), clean text, credit; every statement against the PDFs read a second way (pdf.js reading order, furigana allowed after a kanji; one statement over a page break pinned by id); the curriculum, year ages (Elementary 1 = 6, Grade 2's fractions not in Grade 1), what the card sends, permission off, the card note, the terms credit, the matcher, the prompt line and its absence for English statements. Mutation check: changing one character of one statement (時刻 to 時計) fails the PDF test.
- Updated: `standards.spec.ts` (permissions list), `curricula-stage3-b.spec.ts` (Japan now has statements).
- E2E `tests/tools/curricula-standards.spec.ts`: a Japan Elementary 4 teacher aligns a worksheet (model mocked).
- Live: see 2.7.

### 2.7 Results (2026-11-28)

- Unit: whole suite 2,732 passed (21 new in `asia-standards.spec.ts`). `tsc` clean, ESLint clean on every changed file, language check passed.
- E2E against a staging production build on :3000: `tests/tools/curricula-standards.spec.ts` 5 of 5 (the Japan case new).
- Live (`LIVE_MODEL=1`, `tests/tools/curricula-open-statements-live.spec.ts`): 1 of 1. An Elementary 4 worksheet aligned to 面積の単位... came back in English, on area units (cm², m², km²), with a Japanese touch ("cities and prefectures") and no Japanese script. Screenshot and results in `docs/screenshots/2026-11-28-open-statements-live/` (gitignored). tool_settings checked afterwards (2026-11-28): the worksheet generator uses gpt-5.6-luna, effort low, verbosity medium on both staging and production, so the run is representative.
- Build: the Japan data is its own on-demand chunk (231 KB, 41 KB gzipped); Next 16's build output no longer prints route sizes.
- Release: Japan is behind the existing batch B switch (`curricula_s3_b`), so the statements go live with the batch B release. No migration.

## 3. Taiwan: Curriculum Guidelines of 12-Year Basic Education, frameworks `tw-108-zh` and `tw-108-en` (BUILT 2026-11-28)

### 3.1 Sources

Page: https://www.naer.edu.tw/eng/PageSyllabus?fid=148, "Domains / Subjects Curriculum Guidelines" tab (a POST form; the list is not in the page's first HTML). Fetched 2026-11-28, saved in `docs/standards/taiwan/`:

| File | Document | Language | sha256 |
|---|---|---|---|
| `naer-mandarin-zh.pdf` | 國民中小學暨普通型高級中等學校 語文領域 國語文 | Chinese (no official English) | 210b2bea291bbc294584a6ae5796f88e9481298e9ce82067138a0b6808dcd72c |
| `naer-maths-zh.pdf` | 國民中小學暨普通型高級中等學校 數學領域 | Chinese (no official English) | 334bc052dc1812516470dc162c818074e9eca0c20a3d3a02af269dd42394188a |
| `naer-english-en.pdf` | 語文領域 英語文, 12年國教課綱英譯 (公告版) | Official English translation | 4fc2f86928d378b3b4195a7cec3db1b0bcf2b3771cec1ae5bed1fb6ad719e6a0 |
| `naer-science-en.pdf` | 自然科學領域, 12年國教課綱英譯 (公告版) | Official English translation | 069d594ce73b69c06ea046106d2ed820cca875b27619c052cc67d8dad86e7435 |

NAER also publishes official English ("英譯 公告版") for Social Studies and Technology; not in this batch's scope.

Licence (checked 2026-11-28): NAER's own declaration, 政府網站資料開放宣告, https://www.naer.edu.tw/PageDoc?fid=324 (Chinese only). Section 一 grants "國家教育研究院全球資訊網上刊載之所有資料與素材" free, non-exclusive, irrevocable and sublicensable, for reproduction, adaptation, editing, public transmission and value-added derivatives, on one condition: "然使用時，應註明出處。" (credit the source). Exclusions: patents, trademarks and agency logos (二(一)); some audiovisual, image, score or commissioned works marked as needing consent, and works NAER does not own (二(三)); moral rights to be respected, no malicious alteration, no implied endorsement (三 to 五). It does **not** name the OGDL (the earlier note here was wrong): the credit names NAER's declaration instead. The Ministry of Education issues the guidelines and NAER publishes them; no consent notice is attached to the guideline PDFs. **For the owner:** if you want certainty that 二(三) does not reach Ministry-issued documents, one email to NAER would settle it; the build assumes the declaration covers them, as it covers "all material on the site".

Credits (in `credits.ts`, stored in each JSON, on `/terms` section 13): name the guidelines, the Ministry, NAER and the PageSyllabus URL, say the statements are excerpts "edited by Jooma into a list", and name the declaration's URL.

### 3.2 Structure (for the builder)

- Every statement has a code. Learning performances by stage: maths `n-II-1`, Mandarin `6-I-1`, science `tr-Ⅱ-1` and `po-Ⅲ-1` (the English translations use Roman numeral characters, U+2160 on). Learning content: maths by grade `N-3-1` (11A, 11B and 12 甲/乙 in senior high), Mandarin and science by stage (`Aa-I-1`, `INa-Ⅱ-1`).
- Stages: I = Grades 1 and 2, II = 3 and 4, III = 5 and 6, IV = 7 to 9, V = 10 to 12. Taiwan's registry ages: Grade 1 = 6.
- Maths lists the performances twice (by stage, then by category): take the first listing only.
- Maths learning content is a five-column table (code, item and explanation, notes, teaching aids, linked performances): only the item and explanation column is a statement. Needs a positional table reader.
- Senior high: required courses only (部定必修), not the 加深加廣 electives, matching Japan.
- The card note will need a Chinese line (Mandarin and maths) and none for English and science. Decided at the build: two framework ids, `tw-108-zh` and `tw-108-en` (not `tw-108`: an existing rule says no framework id may start another's).

### 3.3 What a statement is

One coded row of a learning performance (學習表現) or learning content (學習內容) table, its text as printed, with its code (`5-II-3`, `Ab-II-6`, `n-IV-1`, `S-8-6`, `ti-Vc-1`, `BDa-Vc-1`). Stage numerals are written I to V in plain letters (the books mix Ⅳ and IV). Strand: "學習表現 聆聽" or "學習內容 字詞" in Chinese, "Learning content: Matter and energy" in English, with the category names the guidelines print (a test checks each is in the PDF).

Ages: stage I = Grades 1 and 2 (6, 7), II = 8, 9, III = 10, 11, IV = 12 to 14, V and Vc = 15 to 17. Maths content goes by grade (Grade g = age g + 5; 11A and 11B = 16).

Included:
- Mandarin performances and content.
- Maths performances (the first, by-stage listing) and content for Grades 1 to 10, 11A and 11B. Grade 12 is electives only, so Grade 12 has the stage V performances only.
- English performances and content (stages II to V).
- Science performances and content: elementary (stages II and III), junior high (including the three cross-subject themes), senior high required courses (Vc: biology, physics, chemistry, earth sciences).

Left out: electives (maths 12甲/12乙, science Va, English section 3, Mandarin 加深加廣), the uncoded "Inquiry and Practices" course, and the appendices. Marks are dropped from text and code: ◎ (repeated in another stage), * (higher level), and in maths ※ (extension), ★ (not assessed directly), ＃ (taught within another topic). There is no science or English before Grade 3; the guidelines start both at stage II.

### 3.4 What the PDFs do, and what the builder does about it

`scripts/build-asia-standards.mjs --country=taiwan`:

- **Column reader** (Mandarin, English, science):
  - In each column a code starts a statement, and lines below it at the text's indent (within 4 to 6 points) continue it, across a page turn. Headers and stage labels sit at other indents.
  - The code is matched on a copy of the row with every gap spaced, so a statement that starts with a number ("Ab-Ⅰ-1" then "1,000個") keeps its digits.
- **Cell reader** (maths):
  - The code sits in the middle of its cell, with text above and below it, so cells are cut along the table's drawn row rules.
  - Only the item column is the statement, not the notes, teaching aids or linked performances.
  - A cell with no code at the top of a page continues the last one.
- **Small text:** exponents and indices (8.4 pt against 12) become Unicode superscripts and subscripts (𝑎ᵐ⁺ⁿ, 10ˣ, (𝑎+𝑏)²). One with no Unicode form stops the build.
- **Characters:**
  - NFC turns the CJK compatibility forms the fonts use (U+F97E for 量, in 64 statements) into the usual ones.
  - The Symbol font's × (U+F0B4, "3×3×3") is mapped.
  - Any other private-use character stops the build.
- **Drawn symbols:** shapes inside the maths text column, tracked through the drawing transform, mark their cell. Each such cell must be in `TW_FIX` (read off the rendered page), or the build stops.
  - S-9-4 lost two √: "1:√3:2" and "1:1:√2".
  - G-8-1's overline and root became "𝐴̅𝐵̅=√((𝑎−𝑐)²+(𝑏−𝑑)²)". The brackets are added so it reads the same on one line.
  - N-8-2 and N-10-1 keep a √ that is set as text; the shape is only its bar.
- **Column edges vary by page:** elementary science content's stage III codes start at x 324 on some pages, so the edge is 320 (column II text never starts past 316).
- **Page numbers** (y 52 in the English guideline) are dropped below y 56.
- **Kept as printed:** EHa-Vc-3's "roles s", a typo in NAER's English.

### 3.5 Counts (pinned in `tests/unit/taiwan-standards.spec.ts`)

`tw-108-zh` has 724 statements (Mandarin 331, maths 393); `tw-108-en` has 997 (English and science). Per age:

| Age | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Mandarin | 59 | 59 | 79 | 79 | 74 | 74 | 62 | 62 | 62 | 57 | 57 | 57 |
| Mathematics | 25 | 38 | 44 | 46 | 51 | 43 | 63 | 67 | 57 | 58 | 70 | 35 |
| English | | | 50 | 50 | 88 | 88 | 116 | 116 | 116 | 147 | 147 | 147 |
| Science | | | 75 | 75 | 92 | 92 | 246 | 246 | 246 | 183 | 183 | 183 |

JSON sizes: tw-108-zh 199 KB raw (37 KB gzipped); tw-108-en 309 KB raw (50 KB gzipped). Each is its own on-demand chunk.

### 3.6 App changes

- `FrameworkId` gains `tw-108-zh` and `tw-108-en`.
- `FRAMEWORK_NAME`: both "Curriculum Guidelines of 12-Year Basic Education".
- `FRAMEWORK_AGES`: zh 6 to 17, en 8 to 17. Loader cases for both.
- `FRAMEWORK_PERMITTED`: both on, with the licence note.
- `FRAMEWORK_CREDIT`: two credits.
- `FRAMEWORK_LANGUAGE_NOTE["tw-108-zh"]`: "Mandarin and mathematics statements are shown in Chinese, as Taiwan's Ministry of Education publishes them. ..." None for en.
- `/terms` section 13 lists both credits.
- `alignment` on the taiwan entry, and provenance.
- Matcher words:
  - Mandarin, Chinese, 國語, 國文, 中文 map to Mandarin.
  - 英文 maps to English; 自然 maps to Science.
  - In England, "Mandarin" stays a modern language.
- The prompt's own-language line (added for Japan) already fires on Han script.

### 3.7 Tests and results (2026-11-28)

`tests/unit/taiwan-standards.spec.ts`, 25 tests. The data tests cover:
- ids and `frameworkOf`, and that codes are complete.
- No serial number missing in any run.
- Ages by stage or grade, with a shifted-band check.
- Pinned counts, and known statements word for word.
- The written-in symbols.
- Electives, repeats, marks and headers are never statements, and the text is clean.
- The credits.

The PDF tests cover:
- **Every statement is in its PDF**, read in pdf.js order. Because pdf.js reads tables row by row, the text is matched as runs of four or more characters in order. S-9-4 and G-8-1 are exempt by name; TW_FIX guards them.
- **Every code the PDFs print is a statement**, electives aside. Mutation-checked: dropping two statements fails it.
- The category names are in the PDFs.

The wiring tests cover the curriculum entry, the card, permission off, the note, the terms page, the matcher and the prompt line.

The PDF checks found three builder faults during the build, all fixed:
- Page numbers appended to English content.
- A "*" mark in text.
- The INf-III and INg-III runs (13 statements) swallowed into stage II by the column edge.

Results:
- **Unit:** whole suite 2,757 passed; tsc clean; ESLint clean on changed files; language check passed.
- **E2E:** `tests/tools/curricula-standards.spec.ts` 6 of 6 on a staging production build. The new Taiwan Grade 8 case checks:
  - The subjects listed are Mandarin, Mathematics, English and Science.
  - The English statements are in official English.
  - S-8-6 shows in Chinese with its code, is ticked and is sent as `tw-108-zh-ce31a3ca1d`.
  - The note and both credits show.
- **Live** (`LIVE_MODEL=1`): worksheet settings were re-diffed first (staging = production: gpt-5.6-luna, low, medium). Taiwan Grade 8 with S-8-6 (畢氏定理) produced an English worksheet on the Pythagorean theorem, 5,902 characters, with no Chinese script. 1 of 1.

## 5. Norway: LK20 curricula (Udir), framework `no-lk20` (BUILT 2026-11-28)

Batch 2 started at the owner's request ("Lets continue with norway"), under the same rules: official text only, the core four subjects.

### 5.1 Source and licence

- **Data:** Udir's Grep REST API, https://data.udir.no/kl06/v201906/. `scripts/fetch-norway-grep.mjs` saves the plans, their competence aim sets, every aim and the core elements the aims link to in one snapshot. The builder reads only the snapshot, so a build is repeatable.
  - Snapshot: `docs/standards/norway/grep-snapshot.json`, fetched 2026-11-28, 8 plans, 54 sets, 592 aims, 39 core elements.
  - sha256: e153e20de0a5a316626c2690900e827323d96b7260ee833a8b71e8889c682a0a.
  - Udir's page says REST API keys apply from 1 September 2026, but the API answered without one on 2026-11-28. A refetch may need a key.
- **Plans** (all `status_publisert`; the first five revised from 2026-08-01, replacing NOR01-07, MAT01-05, NAT01-04, ENG01-05 and MAT09-01):
  - NOR01-08 Norwegian
  - MAT01-06 Mathematics Years 1 to 10
  - MAT09-02 Mathematics T (Vg1)
  - NAT01-05 Natural science
  - ENG01-06 English
  - MAT08-01 Mathematics P (Vg1), with its vocational 1P-Y versions
  - MAT05-04 Mathematics 2P (Vg2)
  - MAT06-04 Mathematics 2P-Y (Vg3 supplementary)
- **Licence:** NLOD. https://www.udir.no/om-udir/data/ says "Dataene er lagt ut for viderebruk under Norsk lisens for offentlig data (NLOD)" (copy, change, combine, use commercially). The terms page https://www.udir.no/om-udir/data/vilkar-for-bruk/ asks for the credit "Contains data under NLOD, made available on data.udir.no" and says the Udir logo may not be used. The NLOD 2.0 page itself (data.norge.no) did not load (HTTP 406); Udir's wording is used.
- **Language:** every aim carries `nob`, `nno` and `eng` text. Only the Norwegian is the regulation (`forskrift: true`). Udir publishes the English on its curriculum pages (`?lang=eng`) and as PDFs, with no "unofficial" notice found, so under the owner's rule (official English where it exists) the statements are Udir's English. No card language note.

### 5.2 What a statement is, ages and strands

- One competence aim (kompetansemål), Udir's English word for word. Id `no-lk20-km<Grep code>`, no code shown (Udir does not number aims).
- **Ages come from each set's title** (the regulation's "Year 4", "vg1"). A Years 1 to 10 set covers the years since the plan's previous set:
  - After Year 2 = Years 1 and 2; after Year 4 = Years 3 and 4; after Year 7 = Years 5 to 7; after Year 10 = Years 8 to 10. Maths has a set for every year from Year 3.
  - Vg1 = 16, Vg2 = 17, Vg3 and the Vg3 supplementary programme = 18.
  - Grep's own "used in" years are not used: for natural science's Year 4 set (KV1076) they say Years 4 and 5, which would leave Year 3 with no science.
- **Strand:**
  - Years 1 to 10: the first core element the aim links to (e.g. "Energy and matter", "Working with texts in English"). Five maths aims link to none: "Other competence aims".
  - Upper secondary: the course or programme the set is for (e.g. "Mathematics 1P-Y for Building and Construction", "Vg1 programmes for general studies").
- **Upper secondary scope:** the common core (fellesfag) courses in these subjects, vocational programme versions included, since each is required for its students. **For the owner:** this makes Vg1 long (86 maths aims across 12 courses, 86 science aims across 11 programmes; the strand filter narrows it). Dropping the vocational versions is a one-line change in the builder if you prefer.
- **No aims exist for:** science in Vg2; English in Vg2 and Vg3. The common core ends there.

### 5.3 Counts (pinned in `tests/unit/norway-standards.spec.ts`)

592 statements. JSON 168 KB raw, 19 KB gzipped, its own on-demand chunk.

| Age | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Norwegian | 14 | 14 | 16 | 16 | 17 | 17 | 17 | 16 | 16 | 16 | 13 | 22 | 29 |
| Mathematics | 15 | 15 | 12 | 10 | 10 | 11 | 11 | 10 | 11 | 11 | 86 | 7 | 10 |
| Science | 10 | 10 | 17 | 17 | 21 | 21 | 21 | 22 | 22 | 22 | 86 | | 10 |
| English | 11 | 11 | 15 | 15 | 16 | 16 | 16 | 19 | 19 | 19 | 34 | | |

### 5.4 App changes

- `FrameworkId` + `no-lk20`. Name "LK20 curricula (Udir)", ages 6 to 18, loader.
- `FRAMEWORK_PERMITTED` on, with the licence note. `FRAMEWORK_CREDIT` with NLOD's wording. `/terms` section 13.
- `alignment` on the norway entry; provenance.
- Matcher: norsk and Norwegian → Norwegian; matematikk → Mathematics; naturfag → Science; engelsk → English. Elsewhere "Norwegian" matches nothing, as before.

### 5.5 Tests and results (2026-11-28)

- `tests/unit/norway-standards.spec.ts`, 18 tests: ids; the snapshot's plans are the ones in force; **every aim of every set is a statement, word for word, and nothing else is**; subjects, text, ages; ages by set title (KV1076 = Years 3 and 4; a shifted-band check); pinned counts; strands; credit; curriculum wiring, the subjects each year has, the card, permission off, no language note, terms; matcher; no own-language prompt line. Mutation-checked: dropping an aim, editing a text and shifting an age each fail.
- Whole unit suite 2,775 passed; tsc clean; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` 7 of 7 on a staging production build. New Norway Grade 5 case: subject typed as "matematikk"; subjects Norwegian, Mathematics, Science, English; the fractions aim ticked and sent as `no-lk20-km13265`; no language note; NLOD credit shown.
- Live (`LIVE_MODEL=1`, worksheet settings re-diffed earlier today, staging = production): Norway Grade 5, the fractions aim, gave an English worksheet on fractions, decimals and percentages, 4,823 characters. 1 of 1. The spec now restores the Europe and batch C switches too.

## 6. Sweden: Skolverket's syllabuses, frameworks `se-lgr22` and `se-gy25` (BUILT 2026-11-28)

Started at the owner's request ("Do sweden now"), under the same rules: official text only, the core four subjects.

### 6.1 Source and licence

- **Data:** Skolverket's Syllabus API, https://api.skolverket.se/syllabus/v1 (version 1.16.2, status "active"; v2 exists but is "alpha"). `scripts/fetch-sweden-syllabus.mjs` saves the 13 syllabuses in one snapshot; the builder reads only the snapshot.
  - Snapshot: `docs/standards/sweden/syllabus-snapshot.json`, fetched 2026-11-28, sha256 dfc0a856cd43e7b2e183b7acdfc184e0e87a2f9057dc6531127f3108b1a2fcfa.
  - Compulsory school (Lgr22 course syllabuses, from 2022-07-01): GRGRSVE01 Svenska (v15, SKOLFS 2024:590), GRGRMAT01 Matematik, GRGRENG01 Engelska, GRGRBIO01 Biologi, GRGRFYS01 Fysik, GRGRKEM01 Kemi (v14, SKOLFS 2022:8).
  - Upper secondary (GY25 grade-subject syllabuses, for students starting from 2025-07-01): SVEN, MATE, ENGE, NATU (Naturkunskap), BIOG (v1), FYSK, KEMI (v2, from 2026-02-01). The Gy11 course syllabuses they replace (SVE, MAT, ENG, NAK, BIO, FYS, KEM) are cancelled for new students and run out by 2030-06-30: not listed.
- **Licence:** https://www.skolverket.se/om-skolverket/oppna-data/api-for-laroplaner-kurs--och-amnesplaner, under "Villkor för användning": "Villkoren i Skolverkets källicens (Creative Commons)", linking https://creativecommons.org/publicdomain/zero/1.0/deed.sv (CC0 1.0). The parent page says "Det är fritt att använda vår data som är tillgänglig för allmänheten." CC0 asks for no credit; Jooma names the source and says the items are edited excerpts.
- **Language:** the API has Swedish text only (GY25 subjects carry an `englishName` title, nothing more). Skolverket's English Lgr22 PDF (pdf12435) now returns "Sidan kunde inte hittas", no English upper secondary syllabuses were found, and a translation would not be covered by the API's CC0 anyway. So the statements are Skolverket's Swedish, the regulation's text, with a card language note, as for Japan.

### 6.2 What a statement is, ages and strands

- One central content item (`<li>` of centralt innehåll), word for word. Soft hyphens (U+00AD) are removed; 8 en dashes became hyphens (brand rule). Not statements: the lead-ins ("Undervisningen ... ska behandla följande centrala innehåll"), headings, a stray "." paragraph in Svenska 1 to 3, purpose and grading criteria.
- **Years 1 to 3 science:** biology, physics and chemistry carry one identical text (the natural science subjects together, identical once soft hyphens are removed). Listed once; the builder stops if any item is not in all three.
- **Ages:** se-lgr22 Years 1 to 3 = 7 to 9, 4 to 6 = 10 to 12, 7 to 9 = 13 to 15 (Grade 1 is age 7 on the profile). No central content for the preschool class (age 6), so the card is not offered there. se-gy25: levels (nivå) are not tied to a school year, so every level is at 16 to 18 and the level is in the strand.
- **Strand:** the syllabus's own heading: h4, or an `<em>` paragraph (one, "Fysikens arbetsmetode</em>r", is split by the markup and joined). Science in Years 4 to 9 is prefixed by the subject ("Fysik: Fysiken i naturen och samhället"); upper secondary by subject and level ("Matematik nivå 1c: Trigonometri och vektorer", "Svenska nivå 2").
- **Repeats:** the source restates some items word for word in a later band or level (e.g. "Rimlighetsbedömning vid uppskattningar och beräkningar." in all three maths bands; many items shared by Matematik 1a, 1b and 1c). Each copy is its own statement under its own strand.
- **For the owner:** upper secondary lists every level of all seven subjects (Mathematics 111 items over 6 levels; Science 158 over Naturkunskap, Biologi, Fysik, Kemi). The strand filter narrows it. Keeping only Naturkunskap for science, or only some levels, is a one-line change.

### 6.3 Counts (pinned in `tests/unit/sweden-standards.spec.ts`)

627 statements: se-lgr22 271 (81 KB raw, 13 KB gzipped), se-gy25 356 (116 KB raw, 14 KB gzipped), each its own on-demand chunk.

| Age | 7 to 9 | 10 to 12 | 13 to 15 | 16 to 18 |
|---|---|---|---|---|
| Swedish | 22 | 21 | 25 | 29 |
| Mathematics | 22 | 27 | 28 | 111 |
| English | 11 | 18 | 16 | 58 |
| Science | 13 | 33 | 35 | 158 |

### 6.4 App changes

- `FrameworkId` + `se-lgr22`, `se-gy25`. Names "Lgr22 syllabuses (Skolverket)" (ages 7 to 15) and "GY25 subject syllabuses (Skolverket)" (16 to 18), loaders.
- `FRAMEWORK_PERMITTED` on, with the licence note. `FRAMEWORK_CREDIT` for each. `FRAMEWORK_LANGUAGE_NOTE`: "Statements are shown in Swedish, as Skolverket publishes them. Your resource is still written in the language you choose." `/terms` section 13.
- `alignment` on the sweden entry; provenance.
- **Prompt:** the own-language line used to fire only on CJK script. Swedish is Latin script, so `curriculumPromptBlock` now also fires it when a ticked statement's id belongs to a framework with a language note (ids start with the framework id and a hyphen).
- Matcher: svenska and Swedish → Swedish; matematik → Mathematics; naturkunskap, naturorienterande, biologi, fysik, kemi → Science; engelska → English. Elsewhere "Swedish" matches nothing.

### 6.5 Tests and results (2026-11-28)

- `tests/unit/sweden-standards.spec.ts`, 19 tests: ids; the snapshot holds the syllabuses in force (Lgr22 course syllabuses, GY25 grade-subject syllabuses, none ended); **every central content item is a statement, word for word, and nothing else is**; the shared Years 1 to 3 science text listed once; subjects, text, ages; band ages and a shifted-band check; pinned counts; strands (lead-ins excluded, the split heading joined); credits; curriculum wiring (no card for the preschool class), all four subjects at every covered year, the card, permission off, the language note, terms; matcher; the own-language prompt line by framework id (not for no id, an English framework's id, or a look-alike "se-lgr22x-"). Mutation-checked: switching off the id rule and shifting the 4 to 6 band each fail.
- Existing tests updated for the expected change: `standards.spec.ts` (permitted list), `curricula-stage3-c.spec.ts` (Sweden now has statements).
- Whole unit suite 2,794 passed; tsc clean; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` 8 of 8 on a staging production build. New Sweden Grade 4 case: subject typed as "matematik"; subjects Swedish, Mathematics, English, Science; the percentages item ticked and sent as `se-lgr22-0f4fde44a3`; language note and CC0 credit shown.
- Live (`LIVE_MODEL=1`, worksheet settings re-diffed: staging = production, gpt-5.6-luna, low, medium): Sweden Grade 4 with English output, the percentages item, gave an English worksheet "Percentages: Parts of a Whole" (4,025 characters, under 3 Swedish function words). 1 of 1. A first run generated an equally English sheet but failed on a broken regex in the spec (fixed; it cost one extra generation). The switches were confirmed back to false.

## 7. France: programmes d'enseignement (MEN), framework `fr-prog` (BUILT 2026-11-28, phase 1)

Started at the owner's request ("france left on the open license list"), under the same rules: official text only, the core four subjects.

### 7.1 Owner decisions (2026-11-28)

- **Phase 1 = the new programmes only** (2024 to 2026 texts), for the years each is in force in 2026-27. The 2020 and 2019 texts still in force in other years are a later build (phase 2: CE1, CE2 and CM2 languages and science, 6e science, 4e and 3e in every subject; phase 3: the lycee).
- **A statement is one learning objective** (Objectifs d'apprentissage), word for word, without its "Exemples de réussite".
- **The modern language programme (CP, CM1) is listed as "English"**, with the programme's own headings as the strand. It covers every foreign or regional language, not English alone.

### 7.2 Sources and licence

Fetched 2026-11-28 from education.gouv.fr (the site refuses plain clients; a browser user agent and Accept headers work). Saved in `docs/standards/france/` (8.1 MB). Ages are the arrêté's article on entry into force.

| File | Programme | Bulletin officiel | In force 2026-27 for | sha256 |
|---|---|---|---|---|
| `men-c1-lang.pdf` | Langage oral et écrit, cycle 1 | n° 41, 31-10-2024 (MENE2415135A), annexe 1 | PS, MS, GS | 83321493e74b07cc4827aba17a1cd213e2de09fa3955ebea87148b7ae8aafa09 |
| `men-c1-maths.pdf` | Premiers outils mathématiques, cycle 1 | same, annexe 2 | PS, MS, GS | d1473025200ad2f5380d8c196b3099bf9d851f3d0eddaee1c0b2344a708c48fa |
| `men-c1-full.pdf` | Programme de l'école maternelle (science domain only) | n° 19, 7-5-2026 (MENE2608627A) | PS, MS, GS | d4ef177c83542c287cd61b1be35b8cec2416b4a21e9396361623482e42905237 |
| `men-c2-fr.pdf` | Français, cycle 2 | n° 41, 2024, annexe 3 | CP, CE1, CE2 | 4a15d1446a0b46866a7b672b9c12fbd86ccaf6ad92ac878ded677d92ab8b102a |
| `men-c2-maths.pdf` | Mathématiques, cycle 2 | n° 41, 2024, annexe 4 | CP, CE1, CE2 | 0fe8dfba39f78215e4d44f0dc871df80d7c9530267d6de40b49d205d3506caed |
| `men-c2-sci.pdf` | Sciences et technologie, cycle 2 | n° 24, 11-6-2026 (MENE2611650A), annexe 1 | CP (CE1, CE2 from 2027) | 185733129faac109eda69646e4393c29e929183c16dfb8ea7e5a474cda623de8 |
| `men-c2-lv.pdf` | Langues vivantes, cycle 2 | n° 12, 19-3-2026 (MENE2602911A), annexe 1 | CP (CE1, CE2 from 2027) | b3257eda417467b1788ea21e41c06211a7c0f6f9493e2eb8330691ed08f63cb9 |
| `men-c3-fr.pdf` | Français, cycle 3 | n° 16, 17-4-2025 (MENE2504620A) | CM1, CM2, 6e | e7c27f55c212b5ebb92ba8b60b6b1b0761a2301e7c0d0d780171c4cfb6e121ae |
| `men-c3-maths.pdf` | Mathématiques, cycle 3 | same | CM1, CM2, 6e | f3f79a75ca8be7f54409b8b7cee3eafd769c23d12e6c822a253454e2c703b508 |
| `men-c3-sci.pdf` | Sciences et technologie, cycle 3 | n° 24, 2026, annexe 2 | CM1 (CM2, 6e from 2027) | 1aff166de213f84ef963d1ae478d8deeb119440c2ec9dd52be55774be71152cc |
| `men-cm-lv.pdf` | Langues vivantes, cours moyen | n° 12, 2026, annexe 2 | CM1 (CM2 from 2027) | 5a2a35ac1ce93df468c52c3b335861a48f5b42c4c49c958dae3fb9b2b5cb4006 |
| `men-c4-fr.pdf` | Français, cycle 4 | n° 10, 5-3-2026 (MENE2602912A), annexe 1 | 5e (4e 2027, 3e 2028) | 19359a2d376f73f4d41ceb1098bff9ea4f69ab2abb63dc486e67ea30cd338187 |
| `men-c4-maths.pdf` | Mathématiques, cycle 4 | same, annexe 2 | 5e (4e 2027, 3e 2028) | e20a05da6c68a08c4487fc63a3345c902f5249b4bf6e950765bfb9c2da0aadb9 |

Known but not built (phase 2 and 3): the 2020 cycle 2, 3 and 4 programmes (BO n° 31, 30-7-2020); English for collège and lycée (BO n° 22, 29-5-2025: 6e and seconde 2025, 5e, premiere and terminale 2026); lycee maths for seconde and premiere (BO n° 14, 2-4-2026, from 2026-27); the 2019 lycee programmes. The collège and lycée English annexes have few itemised objectives ("Contenus"), so they need a look before being built.

**Licence (correction):** the handover and the Stage 3 build log said "Etalab Licence Ouverte 2.0 / CRPA". What the sites actually say, checked 2026-11-28:
- education.gouv.fr's legal notice (https://www.education.gouv.fr/mentions-legales-du-site-educationgouvfr-4526): "Les documents publics ou officiels ne sont couverts par aucun droit d'auteur et peuvent donc être reproduits librement", and "les ''documents officiels'' sont librement réutilisables : ... les circulaires, directives et autres documents règlementaires", asking that the source be named with "© www.education.gouv.fr - MEN". The same page says other content needs permission for commercial use; that clause is about the site's own editorial content, not official documents. The programmes are annexes to arrêtés (regulatory texts), so the first clause applies.
- Eduscol's legal notice puts its content and downloads under etalab-2.0, third-party material excepted.
- **For the owner:** this is the publisher's own statement, not only the statute (unlike Vietnam), so it was built. If you want it in writing, one email to the Ministry's web office would settle the commercial-use reading.

Credit (`credits.ts`, stored in the JSON, on `/terms` section 13): names the programmes, the six BO issues, the programmes page, says the statements are excerpts edited by Jooma into a list, and gives the mention.

### 7.3 What a statement is, ages and strands

- One objective from an "Objectifs d'apprentissage" table, word for word. Not statements: the examples column, "Attendus de fin d'année", "Automatismes", "Prolongements possibles", "Points de vigilance", prose, and every year or domain not in force (4e and 3e of cycle 4, CE1/CE2/CM2/6e science, CE1/CE2/CM2 languages, the maternelle physical and artistic domains).
- **Ages:** PS 3, MS 4, GS 5 (the cycle 1 bands "À aborder avant 4 ans", "À partir de 4 ans", "À partir de 5 ans"), CP 6 ... 5e 12. The same objective in the same strand at several ages is one statement with every age.
- **Strand:** the programme's own headings, domain first ("Nombres, calcul et résolution de problèmes : Les fractions"); a bold row label inside a table joins it ("Lecture : Identifier les mots ... : En fin de période 1", "Signaux : Lumière"). Cycle 1 language and maths start with "Langage oral et écrit" / "Premiers outils mathématiques".
- Ids: `fr-prog-` + 10 hex digits of sha1(source|strand|text). No codes.

### 7.4 What the PDFs do, and what the builder does about it

`scripts/build-france-standards.mjs` reads text items with positions and real font names (unpdf; `getOperatorList` first, so bold resolves):
- **Two layouts.** Two columns (cycle 1, cycle 2, CP and CM1 science and languages): a "-" at the left column's edge starts an objective, a symbol sub-bullet joins it. One column (cycle 3 and cycle 4 French and maths): one objective per line, a wrapped line 12 pt below, the next objective 14 to 15 pt below; "- " parts under an objective ending in ":" join it (5e).
- **Column edge:** the right column's commonest left edge, its bullets up to 12 pt left of it (a bullet counts double, so one is enough). A run counts only after a 6 pt gap, so "»," at the end of a left line is not mistaken for the edge.
- **Headings:** a line at the text margin (the leftmost x many lines start at) that is all bold, or 10.5 pt and over, or a year heading. Italic only counts right above a table ("Mélanges"), so a wrapped italic line ("vouloir, prendre)") stays in its objective. The title block before "Sommaire" is skipped.
- **Small print** (under 7 pt): stacked fractions are text, numerator above and denominator below the line, and are written "1/2" (8 read, including "a/b"); ordinal endings ("2e") are written plain. Anything else stops the build (FR_FIX, empty).
- **One table has no bullets** (CE2 data): its objectives are told apart by the gap.
- **Hyphens:** "grapho- phonémiques" and "sujet- verbe" joined; "demi -droite" joined (30); "les verbes en -yer" and "(s - c - g)" left as printed. 14 en dashes became hyphens (brand rule).

### 7.5 Counts (pinned in `tests/unit/france-standards.spec.ts`)

1,410 statements; JSON 367 KB raw, 63 KB gzipped, its own on-demand chunk.

| Age | 3 PS | 4 MS | 5 GS | 6 CP | 7 CE1 | 8 CE2 | 9 CM1 | 10 CM2 | 11 6e | 12 5e |
|---|---|---|---|---|---|---|---|---|---|---|
| French | 27 | 37 | 39 | 59 | 56 | 52 | 94 | 83 | 85 | 83 |
| Mathematics | 17 | 28 | 35 | 66 | 65 | 51 | 129 | 115 | 101 | 104 |
| Science | 14 | 15 | 18 | 18 | | | 38 | | | |
| English | | | | 35 | | | 69 | | | |

### 7.6 App changes

- `FrameworkId` + `fr-prog`. Name "Programmes scolaires (Éducation nationale)", ages 3 to 12, loader.
- `FRAMEWORK_PERMITTED` on, with the licence note; `FRAMEWORK_CREDIT`; `FRAMEWORK_LANGUAGE_NOTE`: "Statements are shown in French, as the Ministry of National Education publishes them. Your resource is still written in the language you choose." `/terms` section 13. The prompt's own-language line fires by framework id (as for Sweden).
- `alignment` on the france entry; provenance. The profile's version labels now also name the CP and CM1 science and language programmes (2026) and the CE1, CE2, CM2 and 6e ones (2027).
- Matcher: français, French and the French names of French topics (lecture, écriture, grammaire, orthographe, conjugaison, dictée, vocabulaire) → French; mathématiques → Mathematics; SVT, physique, chimie, questionner le monde, sciences et technologie → Science; anglais, langue(s) vivante(s), LVE → English. In England "French" stays a modern language.

### 7.7 Tests and results (2026-11-28)

- `tests/unit/france-standards.spec.ts`, 20 tests: the 13 sources by sha256; ids; clean text; eleven statements pinned word for word with strand and ages (the fractions, "a/b", the 5e parts, sub-bullets, a statement at three ages, the italic line, a period label, a row label, cycle 1 science, "(A1+)", whole « »); what is never a statement (examples, automatismes, prolongements, 4e, CE1 and CM2 science, the maternelle physical domain, rubric headings); ages by subject; pinned counts; the credit; **every statement is in its PDF**, read in pdf.js order as pieces in order (every piece but the last 12 characters or more, each within 8,000 characters of the one before; the one comma-separated fraction list is pinned instead); curriculum wiring (PS to 5e, not 4e), the subjects per year, the card, permission off, the note, terms; matcher; the own-language line. Mutation-checked: a one-letter change to every statement fails the PDF test (1,410 of 1,410), and "Ajouter 8 à un nombre." is not stitched from nearby words.
- Updated for the expected change: `standards.spec.ts` (permitted list), `curricula-stage3-c.spec.ts` (France now has statements).
- Whole unit suite 2,814 passed; tsc clean; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` 9 of 9 on a staging production build. New France CM1 case: subject typed "mathématiques"; subjects French, Mathematics, Science, English; a fractions objective ticked and sent as `fr-prog-4072c389c7`; language note and the MEN mention shown.
- Live (`LIVE_MODEL=1`, worksheet settings re-diffed: staging = production, gpt-5.6-luna, low, medium): France CM1 with English output, the same objective, gave an English worksheet "Fractions greater than 1: whole numbers and parts" (4,169 characters, under 3 French function words). 1 of 1. Switches confirmed back to false.
- Release: behind the batch C switch (`curricula_s3_c`). No migration.
- **Upkeep:** the in-force years move each September until 2028. At 2027-09-01 the CE1, CE2, CM2, 6e science and CE1, CE2, CM2 language parts of these same PDFs come into force, and 4e for French and maths: change `ages` in `FR_SOURCES` and rebuild (no new reader needed). 3e follows in 2028.

## 8. Brazil and Argentina: step 0, licence check (2026-11-29, NOT CONFIRMED, nothing built)

Owner's rule for this batch: nothing is built until each licence is confirmed.

**Brazil (BNCC, EI and EF).**
- The BNCC PDF (cdn.mec.gov.br/basenacionalcomum.mec.gov.br/images/BNCC_EI_EF_110518_versaofinal_site.pdf, 600 pages, sha256 ad623d7b33986a4e87e1441a4e675064cd30db3650b86a75caefa476e802272b) has no licence, copyright or reproduction notice anywhere. Searched every page for reprodu, licen, direitos, creative, copyright, permitid, "citada a fonte"; the only hits are curriculum text. Page 9 calls it "Este documento normativo".
- basenacionalcomum.mec.gov.br answers 403 to every client, so its footer could not be read.
- The gov.br portal (https://www.gov.br/pt-br/termos-de-uso) says: "Todo o conteúdo deste site está publicado sob a licença Creative Commons Atribuição-SemDerivações 3.0 Não Adaptada." That is CC BY-ND 3.0, which allows commercial use. But it covers the gov.br portal, and the BNCC is not hosted there.
- Statute: Lei 9.610/1998, Art. 8, IV (planalto.gov.br) leaves "os textos de tratados ou convenções, leis, decretos, regulamentos, decisões judiciais e demais atos oficiais" out of copyright. Whether the BNCC counts as an "ato oficial" depends on Resolução CNE/CP nº 2/2017 Art. 1 (whether the Resolution "e seu Anexo" institute it). portal.mec.gov.br and normativasconselhos.mec.gov.br did not resolve from here, so Art. 1 is unread. Even if it reads that way, this is the statute route that was rejected for Vietnam.

**Argentina (NAP).**
- https://www.argentina.gob.ar/terminos-y-condiciones: "El Administrador licencia todos sus contenidos bajo la licencia Creative Commons Atribución 4.0 Internacional ... excepto cuando se declare lo contrario." Its scope list ("Alcance") does not name educ.ar.
- Every NAP booklet now links to educ.ar (for example /recursos/132575 primer ciclo, /132576 segundo ciclo, /110560 séptimo, /110569 to /110576 ciclo básico, /132577 lenguas extranjeras). educ.ar refused the connection from both clients, so no booklet's own notice was read. No Nivel Inicial NAP link was found.

## 9. France phase 2: the 2020 programmes, same framework `fr-prog` (BUILT 2026-11-29)

### 9.1 Owner decisions (2026-11-29)

- **A statement is an "Attendu de fin de cycle" or a "Compétence associée"**, word for word. "Connaissances" (noun lists), examples, repères, commentary and terminology are not statements.
- **Every 2020 part still in force in 2026-27**, core four subjects. 6e and 5e English (the 2025 collège text, few itemised objectives) not built.
- **Cycle 4 science is SVT, physique-chimie and technologie**, all under Science, the strand starting "SVT :", "Physique-chimie :" or "Technologie :".

### 9.2 Source

BO n° 31 of 30 July 2020 (MENE2018714A), https://www.education.gouv.fr/bo/20/Hebdo31/MENE2018714A.htm, fetched 2026-11-29 (browser user agent). Same licence as phase 1. Saved in `docs/standards/france/`.

| File | Annex | Parts read (pages), ages | sha256 |
|---|---|---|---|
| `men2020-c2.pdf` | annexe 1, cycle 2 | languages (22 to 26) and Questionner le monde du vivant, de la matière et des objets (46 to 54; not "l'espace et le temps"), CE1, CE2 | a4c0900b4d9127391f2c096bfc3c2d6460d9432b8f0cdce87b2bae16bcd5f881 |
| `men2020-c3.pdf` | annexe 2, cycle 3 | languages (32 to 40), CM2; sciences et technologie (77 to 88), CM2, 6e | c6d88055f924c65d5d2efcdaff2a3c65b4bfaa4d885b00f6c34bf6d8c3ed32a3 |
| `men2020-c4.pdf` | annexe 3, cycle 4 | French (11 to 34), maths (126 to 136), languages (35 to 46), 4e, 3e; physique-chimie (95 to 105), SVT (106 to 115), technologie (116 to 125), 5e, 4e, 3e | 16efa795f59f25f726e3f443934198e22c01fad04e1ba78a01ed10a11a3a14eb |

Cycle 4 science is on the 2020 text in 5e too: the 2026 texts gave 5e new French, maths and languages only. The phase 1 log's "4e and 3e in every subject" missed that.

### 9.3 What the PDFs do, and what the builder does about it

`readSource2020` in `scripts/build-france-standards.mjs` (phase 1's reader is unchanged; phase 1's 1,410 ids are unchanged):
- **Each topic** (a 14 pt heading) has an "Attendus de fin de cycle" list ("-" items; a bold line followed by items, such as a CECRL level, joins the strand; indented "-" parts under an attendu ending ":" join it without dashes), then tables.
- **Two-column tables** ("Connaissances et compétences associées", examples right): a bold row across the table restates an attendu and heads the strand (two attendus restated one above the other are joined with " ; "); a bold label at the left column's edge heads the items under it; a "-" item is a connaissance and is left out with its indented lines; an unbulleted paragraph is a compétence, ending at a full stop. A compétence ending ":" takes its "-" parts.
- **Column edge:** the lesser of the examples header's x and the commonest start of the right column's text, less 6 pt (the text can start 35 pt left of its header). Header words split by the PDF ("compé" + "tences", "as" + "sociées", "Attendus de fin de" + "cycle", "compétence" singular) are matched without spaces.
- **Cycle 4 maths** (`labelled`): one column; "Connaissances" and "Compétences associées" label "-" lists; only the second are statements; an unbulleted line is commentary.
- **Cycle 4 French** (`dashComp`): the header is reversed ("Compétences et connaissances associées") and every "-" item is a compétence, often in bold; its "o" sub-bullets and wrapped lines (bold too) join it. A row heading can sit above the table header, read before the table opens.
- **Never statements:** "Repères de progressivité" and "Terminologie utilisée" (read nothing until the next list or table), the "Compétences travaillées" box, bold sentences of an introduction (a bold line next to another, or carried on in lower case on the next line, even over a page break), "Croisements entre enseignements".
- **Small print:** three hand fixes in `FR_FIX` (x² = a, CO₂, H⁺ and OH⁻). "Saluer." made the length floor 6.
- **Order:** the 2020 sources are listed by subject, so the card lists every year's subjects as French, Mathematics, Science, English.

### 9.4 Counts (pinned in `tests/unit/france-standards.spec.ts`)

440 new statements, 1,850 in all; JSON one on-demand chunk as before.

| Age | 7 CE1 | 8 CE2 | 10 CM2 | 11 6e | 12 5e | 13 4e | 14 3e |
|---|---|---|---|---|---|---|---|
| French | | | | | | 89 | 89 |
| Mathematics | | | | | | 70 | 70 |
| Science | 23 | 23 | 49 | 49 | 119 | 119 | 119 |
| English | 18 | 18 | 35 | | | 37 | 37 |

### 9.5 App changes

- `FRAMEWORK_AGES["fr-prog"]` now 3 to 14, so the card covers PS to 3e. The credit (`credits.ts` and the JSON) adds "the 2020 cycle 2, 3 and 4 programmes in n° 31 of 30 July 2020". No migration, no new switch (still batch C).

### 9.6 Tests and results (2026-11-29)

- Unit, written first and seen red (9 failing), then green: 27 France tests. New: the 2020 sources by sha256; attendus and compétences pinned with strand and ages (cycle 4 maths, cycle 3 science, SVT, physique-chimie); one pin per layout the reader had to learn (a one-word compétence under a heading inside a Repères block, a CECRL level, parts after ":", a bold wrapped French item under a row set above its table, a two-line cell label, the " ; " row); never statements (connaissances, examples, commentary, Repères, terminology, the Compétences travaillées box, introduction prose, Questionner l'espace et le temps, other subjects); cycle 4 science strands; ages; subjects and their order each year; counts; credit; every statement in its PDF (four hand-checked ones pinned instead: the three small-print fixes and the "o"-bullet statement, whose parts read under 12 characters in pdf.js order). The PDF read's beforeAll now has 60 s (16 PDFs time out at 10 s under the full suite).
- One-off mutation check (not kept): a letter changed in each of the 436 checkable new statements; 433 caught. The 3 that pass are sentences printed twice on their page (an attendu restated as a row heading, or in the examples), so the checker can finish a broken first copy from the second. Not a data fault; noted rather than loosening the checker.
- Whole unit suite 2,821 passed; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` 10 of 10 on a staging production build. New France 3e case: subject typed "SVT"; subjects French, Mathematics, Science, English in that order; 119 science statements; searched and ticked an SVT compétence, sent as `fr-prog-2218b9281b`. Screenshots in `docs/screenshots/2026-11-29-france-phase2/` (gitignored).
- No live model run: no prompt or schema changed (the own-language line already fires by framework id).
- **Upkeep:** each September to 2028, as the new texts come in (section 7.7), shrink the 2020 sources' `ages` (CE1, CE2, CM2, 6e science and CE1, CE2, CM2 languages leave the 2020 text in 2027; 4e French and maths in 2027, 3e in 2028; check the cycle 4 language and science dates then) and rebuild.

## 10. Brazil retry and Finland: step 0 (2026-11-29, NOT CONFIRMED, nothing built)

**Brazil retry, with a real browser (Playwright Chromium).**
- basenacionalcomum.mec.gov.br (home and /a-base): page load timed out at 45 seconds.
- https://www.gov.br/mec/pt-br/acesso-a-informacao/termos-de-uso: HTTP 200, but the page is an image CAPTCHA ("What code is in the image?"). Left alone on purpose: Jooma does not get past CAPTCHAs.
- portal.mec.gov.br (where the Resolution PDF sits) does not resolve from here, and in.gov.br (Diário Oficial search) failed with an HTTP/2 protocol error.
- The Internet Archive holds both the BNCC home page (snapshot 2025-11-29) and the Resolution PDF (snapshot 2025-06-28, path /images/historico/RESOLUCAOCNE_CP222DEDEZEMBRODE2017.pdf), but web.archive.org is blocked for this machine's tools. Not worked around.
- So Brazil still needs the owner to paste, from a browser: the BNCC site footer, MEC's termos de uso, and Art. 1 of Resolução CNE/CP nº 2/2017 (or open the archive snapshots above).

**Finland (ePerusteet, OPH).**
- No explicit licence found. The ePerusteet footer links only to the accessibility statement and the staff login; Opintopolku's /konfo/fi/sivu/kayttoehdot is "Sivua ei löytynyt" (not found); oph.fi open data pages 404; avoindata.fi answers 403 (pages and CKAN API).
- Statute: Tekijänoikeuslaki 404/1961, 9 § (finlex.fi/fi/lainsaadanto/1961/404, read 2026-11-29): "Tekijänoikeutta ei ole: ... 2) muihin ... ministeriöiden ja valtion muiden viranomaisten määräyskokoelmista annetun lain (189/2000) mukaan julkaistaviin päätöksiin, määräyksiin ja muihin asiakirjoihin; ... 4) viranomaisen tai muun julkisen toimielimen päätöksiin ja lausumiin; 5) ... käännöksiin." ("There is no copyright in: ... decisions, regulations and other documents published under the Act on authorities' regulation collections; decisions and statements of an authority; ... translations of these made by or for the authority.") The section does not cover independent works contained in those documents.
- The 2014 core curriculum for basic education (ePerusteet id 419550, diaarinumero 104/011/2014) describes itself as "Opetushallituksen antama valtakunnallinen määräys" (a national regulation issued by OPH) and ships a määräyskirje (maarays_perusopetus_104_011_2014.pdf). So 9 § most likely puts the text outside copyright, in Finnish and in OPH's own Swedish.
- That is the statute route, as for Vietnam, which the owner left out without a lawyer. Owner decides.
- Technically open: the external API (eperusteet-service/api/external/perusteet, /peruste/{id}) answered without a key; peruste 419550 is 9.2 MB of JSON. A build would still need Finnish (and Swedish) output, which Jooma cannot write yet.

**Brazil, the owner's look (2026-11-29).** The owner opened basenacionalcomum.mec.gov.br in a browser: the page has no footer and no termos de uso, only the gov.br bar and the menu (Início, A Base, Histórico, Implementação, Suporte). It says the BNCC "é um documento de caráter normativo". So the site grants nothing explicitly; the only routes left are MEC's own terms page (https://www.gov.br/mec/pt-br/acesso-a-informacao/termos-de-uso, a CAPTCHA for this machine, fine for a person) and the statute (Lei 9.610/1998, Art. 8, IV, with Art. 1 of Resolução CNE/CP nº 2/2017). A retry from here the same day: portal.mec.gov.br and normativasconselhos.mec.gov.br do not resolve, in.gov.br closes the connection, gov.br/mec/pt-br/cne/resolucoes answers with a bot check. Still nothing built.

**Brazil, the last two checks (2026-11-29).**
- MEC's terms page (https://www.gov.br/mec/pt-br/acesso-a-informacao/termos-de-uso): the owner opened it in a browser, HTTP 404. So MEC publishes no reuse terms of its own; nothing grants reuse explicitly.
- Resolução CNE/CP nº 2 of 22 December 2017 (DOU 22-12-2017, Seção 1, pp. 41 to 44), read from the copy at abmes.org.br/public/arquivos/legislacoes/Res-CP-CNE-002-2017-12-22.pdf (sha256 c8f9bdb8fdaab36d0737e70daec6fb018ad80a7ca98bf7850f1c59a1d50882d0; a reproduction of the DOU text by an education association, not the official gazette itself). Art. 1º: "A presente Resolução e seu Anexo instituem a Base Nacional Comum Curricular (BNCC), como documento de caráter normativo que define o conjunto orgânico e progressivo de aprendizagens essenciais ...".
- So the BNCC is the annex of an official act, and Lei 9.610/1998, Art. 8, IV leaves "os textos de ... leis, decretos, regulamentos, decisões judiciais e demais atos oficiais" out of copyright. This is the statute route (as for Finland and Vietnam), but stronger than Vietnam's: the act itself names its annex as part of it. Owner decides.
- **Owner decision (2026-11-29): build Brazil on this route**, crediting the Resolution and the statute on the terms page, behind the batch D switch; Brazil also goes into the permission email batch as a belt-and-braces ask.

## 11. France phase 3: the lycée and English in 6e and 5e, same framework `fr-prog` (BUILT 2026-11-29)

### 11.1 Owner decisions (2026-11-29)

- **Lycée tracks:** the general track. Seconde (common to everyone), then première and terminale voie générale: French (seconde, première; terminale takes philosophy), the maths speciality, science as enseignement scientifique plus the SVT and physique-chimie specialities, English. The strand names the course ("Spécialité SVT : ...", "Enseignement scientifique : ..."). The technological track is not built.
- **English (2025 programmes):** the LVA column only (English learned since primary, nearly every pupil): each "Ce que sait faire l'élève" paragraph at the LVA level, and each strategy or language act listed under "Ce que l'élève peut mobiliser", word for word, without the English examples. Vocabulary, grammar and phonology lists ("Outils linguistiques") and the LVC (third language) are not statements.
- **Maths and science:** a statement is one "Capacité attendue" (maths), "Capacité" (SVT seconde and première), "Capacité exigible" (physique-chimie), "Savoir-faire" (enseignement scientifique), word for word. Contenus, connaissances, savoirs, notions et contenus, démonstrations, algorithm examples, approfondissements, précisions and automatismes are not.
- **French lycée:** "build what it lists": each point of "Étude de la langue" and each objet d'étude.

### 11.2 Decisions taken in the build (for the owner)

- **Terminale SVT** has no required capacités: its right-hand column, "Capacités, attitudes", is called "pistes" (suggestions to teachers) by the text itself. Built as statements (115) because it is the only itemised list; dropping it is one line in `FR_LYCEE_SOURCES`. Some of these items carry the text's own commentary ("La mucoviscidose est suggérée ... le professeur pourra préférer d'autres exemples").
- **Première maths:** the maths part of enseignement scientifique (MENE2602916A, for pupils without the maths speciality) is built too, under "Mathématiques de l'enseignement scientifique".
- **French:** the class tag ("(classe de première)", "(dès la classe de seconde)") is left off the statement; it gives the ages. Grammar points are read from the première text (the shared "Étude de la langue" part, as amended in 2020): "dès la classe de seconde" and "classes de seconde et première" give 2de and 1re. The four expression axes ("l'expression de la condition ;" ...) are left out: they start in lower case inside a sentence.
- **English seconde and première** share most B1+ items word for word (both years target B1+ for LVA): a shared item is one statement with both ages.
- **The English LVA column lists mainly what is new at that level** ("La colonne de droite liste principalement les nouveaux apports"), so an LVA teacher's full set is a little wider than what is built. Noted, not changed.

### 11.3 Sources

All fetched 2026-11-29 (browser user agent). Licence as in section 7.2 (education.gouv.fr legal notice); the two French texts are Eduscol's consolidated copies (Eduscol content under etalab-2.0). Saved in `docs/standards/france/`.

| File | Programme | Bulletin officiel | In force 2026-27 for | sha256 |
|---|---|---|---|---|
| `men2025-lv-college.pdf` | Anglais, collège (annexe 3) | n° 22, 29-5-2025 (MENE2504621A) | 6e (since 2025), 5e (4e 2027, 3e 2028) | 2484ed439d3dc22aeba62f266f6de69f84d0ae563e64054e4bba2bb2c4735a6f |
| `men2025-lv-lycee.pdf` | Anglais, lycée GT (annexe 4) | same | 2de (since 2025), 1re, Tle | eb42345a501efd6f7ace66b71b28f4a48918a7327c61da6d0fca8929008275d7 |
| `men2026-l2-maths.pdf` | Mathématiques, seconde | n° 14, 2-4-2026 (MENE2602914A) | 2de | 05c5403d45bfc3631fa13b5c334822de09bcd68d850d0611044045cddba270de |
| `men2026-l1-maths-spe.pdf` | Spécialité mathématiques, première | n° 14, 2026 (MENE2602917A) | 1re | 5303df0fcf6335f06d00c969a61dcd82cc3fdfd105271ae5c2ef580ff49b6c08 |
| `men2026-l1-maths-es.pdf` | Mathématiques de l'enseignement scientifique, première | n° 14, 2026 (MENE2602916A) | 1re | 7e48c40413ca57a5dcf66230648ea69eaef55d40e620736f0c7eff7bbc82069f |
| `men2019-lt-maths-spe.pdf` | Spécialité mathématiques, terminale | spécial n° 8, 25-7-2019 (MENE1921246A) | Tle (the 2026 text, MENE2602919A, starts 2027-28) | eb8369e7c1611e90f51491fecc5a7c2081a9c57f9c7fbb08d0414677b56ce16f |
| `men2019-l2-svt.pdf` | SVT, seconde | spécial n° 1, 22-1-2019 | 2de | ed2784baa49214dea462e177c23132c78866b8d5615e0dcd8cf1a9df7f49a9c5 |
| `men2019-l2-pc.pdf` | Physique-chimie, seconde | spécial n° 1, 2019 | 2de | ce6d1618110659c87b3ea33d4915295856b5724ced7997f69e34ac88f58f9e0c |
| `men2019-l1-svt.pdf` | Spécialité SVT, première | spécial n° 1, 2019 | 1re | 8eb0e41f95bf4aca37e6231c06109579faf6bf410d6bd2bc210574e66e2762fa |
| `men2019-l1-pc.pdf` | Spécialité physique-chimie, première | spécial n° 1, 2019 | 1re | db43d342edf55e162d0153028b43287e4ece0ce81b4dc75f0730bf368b98c0f0 |
| `men2023-l1-es.pdf` | Enseignement scientifique, première | n° 25, 22-6-2023 | 1re | 93c1cec42600166c14634b3714f4298dbd6f5805f1fee1753f33e6631cfa616a |
| `men2019-lt-svt.pdf` | Spécialité SVT, terminale | spécial n° 8, 2019 (MENE1921252A) | Tle | d2cbd06f2e8099d9080f17f3abb5b0fc90460b86b3c11f808b99daa01f77f897 |
| `men2019-lt-pc.pdf` | Spécialité physique-chimie, terminale | spécial n° 8, 2019 (MENE1921249A) | Tle | c07f8b2db9d22a6c2b9ab8386cf7ba323bc2c56abacb3f560dd97d02b383de18 |
| `men2019-lt-es.pdf` | Enseignement scientifique, terminale | spécial n° 8, 2019 (MENE1921241A) | Tle | e127df061fa4d41dd9423eb4e00ee63584eb6aa62f86952b5730d1cdc8d1a0c6 |
| `men2019-l2-fr.pdf` | Français, seconde (annexe 1), Eduscol consolidated (with the JORF of 8-10-2020) | spécial n° 1, 2019 | 2de | b54b6422d0eb2fb906e6ad6c79a2e95e6cae00e3fa113da5f7499eee4cc53ae7 |
| `men2019-l1-fr.pdf` | Français, première (annexe 2), Eduscol consolidated (with spécial n° 6, 31-7-2020 and n° 40, 22-10-2020) | spécial n° 1, 2019 | 1re | b88b5c685ec05d44b0c22d64f491443759fc0f544fe9ad33e626fb6cc29bf65a |

The lycée page on education.gouv.fr (/reussir-au-lycee/les-programmes-du-lycee-general-et-technologique-9812) still links the 2019 seconde maths text; the 2026 one (BO n° 14) replaces it from 2026-27, so the BO copy was used.

### 11.4 What the PDFs do, and what the builder does about it

`readLycee` in `scripts/build-france-standards.mjs`, four readers (phases 1 and 2 unchanged; their 1,850 ids are unchanged):
- **`list` (maths, SVT seconde and première):** from the programme's title ("Programme", "Thématiques étudiées"; the preamble's table of competences is skipped). A bold heading at the margin is a topic if "Contenus", "Capacités" or "Connaissances" follows before the next heading, else a domain; a 14 to 15 pt title sets the part (terminale: "Algèbre et géométrie", "Analyse"). Headings and labels can start with a Symbol glyph. Under "Capacités (attendues)", each bulleted item (−, -, or a Symbol bullet) with its indented lines is a statement; a lower-case part under an item ending ":" joins it. SVT: a centred title right above "Connaissances" (on one or two lines), or a bold line just right of the margin, is the sub-topic.
- **`cols` (physique-chimie, enseignement scientifique, terminale SVT):** the statements are the column under the header (`Capacités exigibles`, `Savoir-faire`, `Capacités, attitudes`); its edge is the commonest run start between the left column and the header. A paragraph ends at a gap wider than a wrapped line (1.3 x the font size, at least 12.5 pt: the 2023 text is 8.5 pt on 12 pt); a sentence carried on in lower case or after a comma joins however far down; a heading in the way does not cut it. Headings: a 14 pt line is the theme ("Constitution et transformations de la matière", "Mesure et incertitudes"), "Thème 1: ..." too; a numbered bold line is a sub-theme ("1.Décrire un mouvement" written "1. Décrire ..."); "A) ..." across the table is a row. A row or heading can run past the column edge without ending the table; prose past the edge ends it. A sub-theme heading ends the table only if its own table (a header) follows. Terminale SVT (`boldRows`) has bold unnumbered headings and starts tables under them without repeating the header row (the last edge is kept). Cross-references ("↔ Grandeurs et mesures." and their wrapped lines), the "Activités expérimentales support de la formation" header, "Notions abordées en seconde" boxes and "Prérequis et limites" are left out. "- " parts after an item ending ":" join it.
- **`en` (English):** year by "Classe de ..." (14 pt); "Repères linguistiques – LVC" and "Outils linguistiques" skip until the next part. Under each activity, "Ce que sait faire l'élève": the paragraphs under the LVA level label, one per "Il peut ..." (or "S'agissant ..."). "Ce que l'élève peut mobiliser": the level labels ("A1 | A1+") set the split; the right column is kept, checked to be the LVA level each time. A "-" item (its dash can sit up to 15 pt left of the split) runs until a line ends in ".", ":" or ";"; what follows is an example. Bold words inside items are not group headings: only "Des stratégies", "Des actes langagiers" and the like are. A Wingdings sub-bullet under a short "- À l'oral" or "- À l'écrit" is its own strategy, that label in the strand; elsewhere such bullets list examples and are left out.
- **`fr` (French):** the bold points between "II – Étude de la langue : objets d'étude" and "III – Étude de la langue" (the première text only), joined over two lines up to the class tag; the bold "... siècle" headings under "Les objets d'étude".
- **Glyphs:** the Symbol font's Greek letters come through as private-use code points (0xf000 plus the letter's place) and are written in (β, ν, δ, λ, ρ); any other private-use glyph left after the hand fixes stops the build.
- **Small print:** 22 hand fixes in `FR_FIX` (indices, exponents, ions, chemical formulas, the measurement quotient, W_AB(F⃗) = F⃗.AB⃗, 1/10⁶), read off the rendered pages and the text layer. Capital subscripts are written with an underscore (P_A(B), K_A, m_mes, m_ref), for which Unicode has no subscript letter. The Lewis list was checked item by item against the page's runs.

### 11.5 Counts (pinned in `tests/unit/france-standards.spec.ts`)

1,193 new statements, 3,043 in all (one on-demand chunk as before).

| Age | 11 6e | 12 5e | 15 2de | 16 1re | 17 Tle |
|---|---|---|---|---|---|
| French | | | 9 | 12 | |
| Mathematics | | | 61 | 62 | 52 |
| Science | | | 187 | 280 | 353 |
| English | 40 | 40 | 45 | 45 | 50 |

By source: seconde maths 61, première speciality 43 and enseignement scientifique maths 19, terminale maths 52; SVT 68, 111, 115; physique-chimie 119, 104, 167; enseignement scientifique 65 (1re), 71 (Tle); English collège 80, lycée 140 before merging shared items; French 4 + 12.

### 11.6 App changes

- `FRAMEWORK_AGES["fr-prog"]` now 3 to 17, so the card covers PS to terminale. The credit (`credits.ts` and the JSON) adds the lycée BOs, BO n° 22 of 2025 and the Eduscol consolidated French texts. No migration, no new switch (still batch C).
- Matcher: "enseignement scientifique" typed picks Science (SVT, physique and chimie already did).
- Provenance note for France updated.

### 11.7 Tests and results (2026-11-29)

- Unit: the new tests were run against the phase 2 data and failed (8 of 11; the 3 that pass are guards that hold trivially there), then green on the new data. New: the 16 sources by sha256; maths pins (a domain and topic strand, parts after ":", première speciality and enseignement scientifique maths, terminale's glyph-led headings); science pins, one per layout (SVT list and centred sub-topic, a physique-chimie "A)" row, a wrap pushed down by a vector arrow, enseignement scientifique 8.5 pt, terminale SVT headings without header rows and "- " parts), the Greek letters; English pins (LVA descriptor and item, an item ending ":" without its examples, the À l'écrit sub-bullets shared by 2de and 1re, the LVA level per year); never statements (LVB column and level, examples, Wingdings example lists, contenus, automatismes, notions et contenus, savoirs, the header, LVC, outils linguistiques, no English sentence, no private-use glyph); French pins (ages from the tags, no French in terminale, no class tag); every lycée strand names its course; ages, subjects per year (terminale without French) and counts; every statement in its PDF (23 hand-checked: the 22 FR_FIX texts, and "MM'" whose prime pdf.js reads before the letters). The PDF read's beforeAll now has 180 s (32 PDFs).
- Whole unit suite 2,828 passed; tsc clean; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` 11 of 11 on a staging production build. New France terminale case: subject typed "physique-chimie"; subjects Mathematics, Science, English (no French); 353 science statements; searched and ticked a physique-chimie capacité, sent as `fr-prog-8b0ca21601`. Screenshot `worksheet-france-terminale-pc` (gitignored).
- No live model run: no prompt or schema changed.
- **Upkeep (France):** at 2027-09-01 terminale maths moves to the 2026 text (MENE2602919A, BO n° 14 of 2026, not fetched yet) and 4e English to the 2025 collège text; 3e English in 2028. Change `FR_LYCEE_SOURCES` / `years` and rebuild.

## 12. Brazil: Base Nacional Comum Curricular (MEC), framework `br-bncc` (BUILT 2026-11-29)

### 12.1 Owner decisions (2026-11-29)

- **Licence route:** build on the statute (section 10): Resolução CNE/CP nº 2/2017 Art. 1º makes the BNCC the Resolution's annex, and Lei 9.610/1998 Art. 8, IV excludes official acts. Credit the Resolution; Brazil also goes into the permission emails as a belt-and-braces ask.
- **Scope:** Ensino Fundamental (1º to 9º ano), the core four: Língua Portuguesa, Matemática, Ciências, Língua Inglesa (6º to 9º ano only, as the BNCC sets it). No ensino médio.
- **Educação Infantil:** Pré-escola only (the "crianças pequenas" objectives, code EI03, for Pré-escola 1 and 2), two campos de experiências: "Escuta, fala, pensamento e imaginação" listed as Portuguese, and "Espaços, tempos, quantidades, relações e transformações" listed under its own name as one subject ("Spaces, times, quantities"), since its objectives mix maths and science and splitting them would be Jooma's judgement.
- A statement is one habilidade (or objetivo), word for word, in MEC's Portuguese, its code kept.

### 12.2 Source

`docs/standards/brazil/bncc-ei-ef.pdf`, the BNCC (Educação Infantil and Ensino Fundamental, final version, 600 pages), cdn.mec.gov.br/basenacionalcomum.mec.gov.br/images/BNCC_EI_EF_110518_versaofinal_site.pdf, sha256 ad623d7b33986a4e87e1441a4e675064cd30db3650b86a75caefa476e802272b (the copy read in step 0). Beside it, `resolucao-cne-cp-2-2017.pdf` (the ABMES copy of the Resolution, sha256 c8f9bdb8fdaab36d0737e70daec6fb018ad80a7ca98bf7850f1c59a1d50882d0). poppler calls the BNCC PDF damaged (xref table); pdf.js reads it.

### 12.3 What the PDF does, and what the builder does about it

`scripts/build-brazil-standards.mjs`:
- **Spreads:** each table is set across two pages: the even page has "UNIDADES TEMÁTICAS | OBJETOS DE CONHECIMENTO" (or "PRÁTICAS DE LINGUAGEM | ..."), the facing page "HABILIDADES", row for row. The strand is the unit (or prática) whose row starts level with or above the habilidade on the facing page, carried over from earlier spreads of the same component; for Portuguese and English, the campo de atuação or eixo row across the table ("TODOS OS CAMPOS DE ATUAÇÃO", "CAMPO JORNALÍSTICO-MIDIÁTICO", "EIXO ORALIDADE"), named up to its dash, comes first. Objetos de conhecimento are not in the strand: a row can hold several against several habilidades, so pairing them would be a guess. A new component's title resets the carried strand. A footnote under a table ("*Considerar ...") is not a unit.
- **Habilidades:** a code "(EF01MA01)" starts one; its lines follow until the next code. Portuguese sets years side by side in some rows (8º | 9º; 3º | 4º | 5º): a line with codes at two or more x opens a row of columns, and its lines split at those x until every habilidade in it has ended; a full-width habilidade after it takes whole lines again. A habilidade cut by the page carries on at the top of the next.
- **Ages from the code:** "01" is the 1º ano (age 6), a span "15" the 1º to 5º, "69" the 6º to 9º. EI03 is ages 4 and 5.
- **Educação Infantil:** three columns per campo (bebês, crianças bem pequenas, crianças pequenas), a row of codes and the texts under them; the EI03 column is read.
- **Text:** running headers (7 pt) and page numbers are dropped; a hyphen repeated on the next line when a compound breaks at it ("fonema-" / "-grafema", Portuguese typesetting) is one hyphen; a line break after "/" keeps no space; 160 en dashes became hyphens (brand rule). EF67LP27 is printed without a final full stop (checked on the page; listed in `NO_STOP`); EF69LP28 ends on a closing quote. A code printed twice must have the same text.

### 12.4 Counts (pinned in `tests/unit/brazil-standards.spec.ts`)

854 statements, every code of the core four the PDF prints: Língua Portuguesa 391, Matemática 247, Ciências 111, Língua Inglesa 88; EI03 9 (Escuta, fala ...) and 8 (Espaços, tempos ...).

| Age (year) | 4 (Pré 1) | 5 (Pré 2) | 6 (1º) | 7 | 8 | 9 | 10 (5º) | 11 (6º) | 12 | 13 | 14 (9º) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Portuguese | 9 | 9 | 64 | 67 | 77 | 77 | 78 | 106 | 108 | 109 | 105 |
| Spaces, times, quantities | 8 | 8 | | | | | | | | | |
| Mathematics | | | 22 | 23 | 28 | 28 | 25 | 34 | 37 | 27 | 23 |
| Science | | | 6 | 8 | 10 | 11 | 13 | 14 | 16 | 16 | 17 |
| English | | | | | | | | 26 | 23 | 20 | 19 |

(Portuguese counts are high because the BNCC sets many habilidades for spans of years: EF15LP, EF35LP, EF67LP, EF69LP, EF89LP.)

### 12.5 App changes

- `FrameworkId` + `br-bncc`. Name "Base Nacional Comum Curricular (MEC)", ages 4 to 14, loader (its own on-demand chunk).
- `FRAMEWORK_PERMITTED` on, with the legal basis; `FRAMEWORK_CREDIT` (MEC, the Resolution, the statute, edited); `FRAMEWORK_LANGUAGE_NOTE` ("Statements are shown in Portuguese, as Brazil's Ministry of Education publishes them. Your resource is still written in the language you choose."); `/terms` section 13. The prompt's own-language line fires by framework id.
- `alignment` on the brazil entry; provenance note. Batch D switch (`curricula_s3_d`) as before; no migration.
- Matcher: português, língua portuguesa → Portuguese; matemática → Mathematics; ciências → Science; inglês, língua inglesa → English.

### 12.6 Tests and results (2026-11-29)

- Unit `tests/unit/brazil-standards.spec.ts`, 17 tests, run before the app wiring (9 failed: ids' framework, ages, permission, credit, card, note, terms, matcher, prompt), then green: the two sources by sha256; ids are the codes; clean text (no doubled hyphen, no slash space, no dash); every core-four code there and no other component or campo; ages from codes; pins (a maths, science and English habilidade; Portuguese across all campos; a full-width habilidade after an 8º | 9º row; the 9º column; the 5º column of a three-column row with its hyphen joined; the printed missing stop; two EI03 objectives); strands (no footnote, no Portuguese or English field in maths or science, English always under an eixo, no running header in a text); credit; every statement in the PDF read in pdf.js order (and a changed character is caught); curriculum wiring (Pré-escola 1 to 9º ano, not the ensino médio), subjects per year in order, the card, permission off, the note, terms; matcher; own-language prompt line.
- `curricula-stage3-d.spec.ts` (Brazil now has statements) and `standards.spec.ts` (permitted list) updated for the expected change.
- Whole unit suite 2,845 passed; tsc clean; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` on a staging production build: a 3º ano teacher sees Portuguese, Mathematics and Science; Mathematics lists 28 statements; EF03MA01 shows its code, the language note and the Resolution credit; the request carries "EF03MA01: Ler, escrever..." (the code goes first, as for Taiwan). 12 of 12 passed.
- **Not tested, on purpose:** whether a strand's objeto de conhecimento would help teachers find a habilidade (left out as above); how well the matcher picks Portuguese statements for English topics across many topics (one live case would show it).

## 13. The topic matcher, live, with English topics (2026-11-29)

`tests/tools/curricula-matcher-live.spec.ts` (LIVE_MODEL=1), the matcher NOT mocked, English output chosen, staging tool_settings equal to production (suggest-subject gpt-4o-mini; worksheet-generator gpt-5.6-luna, low, medium).

- Brazil 3º ano, "Maths", "Reading, writing and comparing numbers up to 1000": EF03MA01, EF03MA02, EF03MA04; an English worksheet on numbers to 1,000. Passed first time.
- France terminale, "Physics", "Radioactive decay and half-life": the first run picked three **SVT** rock-dating objectives (Science holds SVT, physique-chimie and enseignement scientifique). Fixed in `app/lib/standards/suggest.ts`: a typed discipline (physics, chemistry, biology, geology, SVT, life or earth science; fysik, kemi, biologi) keeps its own strands inside Science where strands name them (France from 5e, Sweden from grade 4), never narrowing to nothing and never from the topic. Also: "geology" now means Science, and "éducation physique" no longer does (it is PE). Rerun: three physique-chimie objectives (isotopes on an (N,Z) diagram, the population of radioactive nuclei, the decay law and curve), an English worksheet on decay curves. Unit tests in france-standards and sweden-standards; the live spec now pins physique-chimie.

## 14. Argentina: step 0 again (2026-11-29, CLOSED, nothing built)

educ.ar still refuses every connection, and the owner cannot open it either. The NAP do reach us from two other Ministry hosts:
- the CFE resolutions, with the NAP as their annexes: https://cfe.educacion.gob.ar/resoluciones/res04/228-04-aneegb.pdf (Res. CFE 228/04 Anexo II, primer ciclo, 29 pages, sha256 a5fb10fad84b663128bb6bcaf3fd8aa3f60b53b659822b721aaf97ce75ef3ffe);
- the Biblioteca Nacional de Maestros: https://bnm.educacion.gob.ar/digital/documentos/EL000977.pdf (the NAP Primer Ciclo booklet, 36 pages, sha256 f95a8b51326f2a15200c7cbb1fa8e3bc7c28865ad9fdc5b48edf96b7b9f775f5).

Licence findings:
- https://www.argentina.gob.ar/terminos-y-condiciones: "El Administrador licencia todos sus contenidos bajo la licencia Creative Commons Atribución 4.0 Internacional", the Administrador being "el Estado Nacional". But its Alcance lists only the Portal del Estado Nacional (argentina.gob.ar), Turnos, some apps and surveys. educacion.gob.ar, cfe.educacion.gob.ar and bnm.educacion.gob.ar are not named.
- cfe.educacion.gob.ar's home page returns an empty body; bnm.educacion.gob.ar has no licence or copyright notice. Neither PDF has one (searched for reprodu, licen, derechos, creative, copyright, Hecho el depósito, 11.723, ISBN).
- Ley 11.723 (current text, argentina.gob.ar/normativa, all 89 articles read): no article leaves laws, decrees, resolutions or other official acts out of protection, so the statute route used for Brazil does not exist here. Art. 10 allows up to a thousand words with commentary for teaching, which does not fit a statement bank.
- No full NAP text was found on argentina.gob.ar itself (where CC BY 4.0 would apply); its pages only cite the NAP and link to educ.ar.
- Trying educ.ar's file servers (backend.educ.ar, cdn.educ.ar) was blocked by the session's safety check as a way round the refused site, and was not pursued.

Result: no open licence confirmed. Not built. Permission ask added as row 78 of docs/curricula-permissions.md.

## 15. Finland and Vietnam: owner decisions (2026-11-29)

Owner: treat both like Brazil. Build on the statute route (Finland: Tekijänoikeuslaki 9 §; Vietnam: IP Law Art. 15 with Circular 32/2018/TT-BGDĐT), credit the official source and the statute on the terms page, and add both to the permission email batch as confirmation asks. Finland goes behind the batch C switch, Vietnam behind batch B; no migration.

- **Finland (`fi-` framework):** basic education, grades 1 to 9 only (core curriculum 2014 as amended; no pre-primary, no lukio). Core four: Finnish language and literature; maths; science (environmental studies 1 to 6, biology, physics, chemistry 7 to 9); English (A1). Language: OPH's own English where it exists and matches the text in force (9 § 5 covers authority translations); Finnish where it does not, with a card note. Never Jooma's translation.
- **Vietnam (`vn-` framework):** grades 1 to 12, core four: Vietnamese (grades 1 to 9) and Literature (10 to 12); maths; science (Nature and Society 1 to 3, Science 4 to 5, Natural Sciences 6 to 9, physics, chemistry and biology 10 to 12); English. Statements are the "Yêu cầu cần đạt" per grade, verbatim Vietnamese with a card note (the English copies online are a private law library's, not MOET's). Step 0 checks for an official MOET English text and for later amendments (e.g. Circular 13/2022).
- Order: Finland first (open ePerusteet API), then Vietnam.

## 16. Finland: core curriculum for basic education (OPH), framework `fi-pops` (BUILT 2026-11-29)

Owner decisions in section 15. Built by Opus.

### 16.1 Source and licence

- **Data:** ePerusteet's open external API, https://eperusteet.opintopolku.fi/eperusteet-service/api/external/peruste/419550 (no key). `scripts/fetch-finland-eperusteet.mjs` saves the curriculum's metadata, its three grade bands and the eight syllabuses in one snapshot; the builder (`scripts/build-asia-standards.mjs --country=finland`) reads only the snapshot.
  - Snapshot: `docs/standards/finland/eperusteet-snapshot.json`, fetched 2026-11-29, 1.2 MB, sha256 287559d59e5795d79f47ddba365f6ccb72c4ffde9badc32a0a71d05423ad2c81.
  - Curriculum: Perusopetuksen opetussuunnitelman perusteet 2014, diaarinumero 104/011/2014, in force from 2015-01-01, no end date, last published 2026-09-15 (the text as amended). It is the only basic education core curriculum in ePerusteet's list (koulutustyyppi_16), next to the before and after school activities one.
  - Syllabuses: Suomen kieli ja kirjallisuus (AI1, 466341), Matematiikka (466344), Ympäristöoppi (428820), Biologia (478970), Fysiikka (466346), Kemia (466347), Englanti, A-oppimäärä (600171, Grades 3 to 9), Vieras kieli, A1-oppimäärä (6800072, Grades 1 and 2, the 2019 A1 text every A1 language uses).
- **Licence:** none published (section 10). Statute route: the curriculum is "Opetushallituksen antama valtakunnallinen määräys"; Tekijänoikeuslaki 404/1961, 9 § leaves regulations and decisions of authorities out of copyright. The credit names OPH, the regulation, ePerusteet and the statute. Confirmation ask: permission register row 79.
- **Language:** ePerusteet holds Finnish and Swedish only (`kielet`). OPH's English is a paid book of the 2014 text (OPH FAQ: the English version "can be purchased"), not the amended text in force, so under section 15 the statements are Finnish, with a card language note. Swedish was not built (owner: Finnish fallback).

### 16.2 What a statement is, ages and strands

- One objective of instruction (opetuksen tavoite) of a grade band, OPH's Finnish word for word: "T6" is the code, the rest is the text. Not statements: content areas (sisältöalueet, long paragraphs), assessment criteria, the derived learning objectives for final assessment, and the subject's task and working-method texts.
- **Ages:** from each band's grades (vuosiluokka_N) in the snapshot, Grade N at age N + 6 (Grade 1 is 7 on the profile): Grades 1 and 2 = 7 and 8, 3 to 6 = 9 to 12, 7 to 9 = 13 to 15. No pre-primary or upper secondary (owner).
- **Strand:** the objective's area (kohdealue, e.g. "Käsitteelliset ja tiedonalakohtaiset tavoitteet"), exactly one per objective or the build stops. The Grades 1 and 2 A1 syllabus names no areas, so its strand is the content area each objective links to (one each), the same five areas as Grades 3 to 9 English. Biology, physics and chemistry put the subject first ("Fysiikka: Fysiikan tiedot ja niiden käyttäminen"); environmental studies (Grades 1 to 6) holds them together.
- **Grades 1 and 2 English:** the A1 text is written for any A1 language; listed as English (most Finnish pupils' A1 is English), as France's CP and CM1 language programme is. **For the owner:** one line to drop.
- Subject order in the card: Finnish, Mathematics, Science, English (the builder walks a fixed list; number keys would sort Science first).

### 16.3 Counts (pinned in `tests/unit/finland-standards.spec.ts`)

201 statements, their own on-demand chunk.

| Grades | 1 and 2 | 3 to 6 | 7 to 9 |
|---|---|---|---|
| Finnish | 14 | 15 | 17 |
| Mathematics | 12 | 14 | 20 |
| Science | 15 | 19 | 44 (biology 14, physics 15, chemistry 15) |
| English | 10 | 11 | 10 |

### 16.4 App changes

- `FrameworkId` + `fi-pops`. Name "National core curriculum for basic education (EDUFI)", ages 7 to 15, loader.
- `FRAMEWORK_PERMITTED` on, with the statute note. `FRAMEWORK_CREDIT`, `FRAMEWORK_LANGUAGE_NOTE` ("Statements are shown in Finnish, as the Finnish National Agency for Education publishes them. ..."). `/terms` section 13.
- `alignment` on the finland entry (behind the batch C switch, no migration); provenance.
- Matcher: Finnish, suomi, suomen kieli, äidinkieli to Finnish; matematiikka to Mathematics; ympäristöoppi, biologia, fysiikka, kemia, luonnontieteet to Science; englanti to English. Discipline filter: Physics/fysiikka, Chemistry/kemia, Biology/biologia keep their "Fysiikka:", "Kemia:", "Biologia:" strands in Grades 7 to 9.

### 16.5 Tests and results (2026-11-29)

- `tests/unit/finland-standards.spec.ts`, 18 tests: ids; the snapshot is 104/011/2014, no end date, the eight syllabuses; **every objective of every band is a statement, code and text word for word, and nothing else is**; subjects, T codes, tidy text, ages; ages by grade and a shifted-band check; pinned counts; strands; credit; curriculum wiring (Grades 1 to 9 only), all four subjects at every grade, the card, permission off, language note and terms; matcher; disciplines; capped English-topic list; own-language prompt line by framework id. Mutation-checked: dropping a statement (4 fail), editing a text (1) and shifting the 3 to 6 band (3).
- Existing tests updated for the expected change: `standards.spec.ts` (permitted list), `curricula-stage3-c.spec.ts` (Finland now has statements).
- Whole unit suite: 2,868 passed, 3 failed before those two updates (all three the expected change); the two files then 56 of 56. tsc clean; ESLint clean on changed files; language check passed.
- E2E `tests/tools/curricula-standards.spec.ts` 13 of 13 on a fresh staging production build. New Finland Grade 4 case: subject typed "matematiikka"; subjects Finnish, Mathematics, Science, English; T11 (geometric properties) ticked and sent as `fi-pops-469603`; language note and statute credit shown.
- Live (`LIVE_MODEL=1`; worksheet settings staging = production, gpt-5.6-luna, low, medium): Finland Grade 4, English output, T11: "Shape Detectives: Exploring Geometric Properties", 5,618 characters, 0 Finnish function words. 1 of 1. A first run made an equally English sheet (5,359 characters) but failed on the spec's word-boundary regex, broken by a Python edit (fixed with the Edit tool; one extra generation). Switches confirmed back to false.

## 17. Vietnam: step 0 (2026-11-29, BLOCKED, nothing built)

Owner decisions in section 15 (Grades 1 to 12, core four, verbatim Vietnamese, official sources only; stop rather than use other sites' copies).

- **The subject programmes are only on moet.gov.vn, which is unreachable from here.** Circular 32/2018/TT-BGDĐT's annexes (the overall programme and one programme per subject) sit on the Ministry's portal (vbpl.vn and moet.gov.vn list it as "Hết hiệu lực một phần", partly superseded, effective 2019-02-15). moet.gov.vn resets or refuses the connection from this machine and from the web-fetch tool (ECONNREFUSED 117.5.229.196:443, twice). Not worked around.
- **The Official Gazette did not print it.** congbao.chinhphu.vn lists the Ministry's Circulars 28 to 31, 33 and 34 of 2018, but not 32 (listing pages 34 and 35, checked 2026-11-29). vbpl.vn's page for it (ItemID=146721) redirects to the home page from here.
- **Reuse terms found:** the Gazette's footer says "Ghi rõ nguồn 'congbao.chinhphu.vn' khi phát hành lại thông tin từ các nguồn này" (name the source when republishing). That covers what the Gazette carries, which is not the programmes. The statute route stands: IP Law Art. 15 (legal normative documents are not protected).
- **Amendments, read from vanban.chinhphu.vn (the Government's document system, reachable):**
  - 20/2021/TT-BGDĐT (Article 3 of the Circular: the rollout schedule).
  - 13/2022/TT-BGDĐT (2022-08-03; https://datafiles.chinhphu.vn/cpp/files/vbpq/2022/08/13-bgddt.signed.pdf, 68 pages, a scan with no text layer; press and vbpl say it amends the overall programme and makes History compulsory in upper secondary; whether it touches the core four was not confirmed without OCR).
  - 17/2025/TT-BGDĐT (2025-09-12; https://datafiles.chinhphu.vn/cpp/files/vbpq/2025/9/17-bgddt.pdf): History and Geography (primary, lower secondary), History Grade 10, Geography and Civic Education only. None of the core four.
  - A 2026 draft (datafiles .../2026/9/78-bgddt.signed.pdf) amends continuing education programmes (History, Geography, Economics and Law), not general schools. A separate 2026 draft (xaydungchinhsach.chinhphu.vn, August 2026) would make English compulsory from Grade 1 from 2028-29; still a draft, so the text in force is unchanged.
- **Also likely:** the Ministry's programme PDFs are often scans, so a verbatim build may need OCR of Vietnamese text with diacritics, which would need a full check against the page images.
- **Retry with a real browser (Playwright Chromium, 2026-11-29):** moet.gov.vn timed out; vbpl.vn (both pages for ItemID 146721) and phapluat.gov.vn answered 403 Forbidden. The owner cannot open moet.gov.vn either (2026-11-29), so it is not only this machine. Vietnam is parked until an official copy can be reached.
- **Next, needs the owner:** open moet.gov.vn in a browser (Văn bản > Thông tư 32/2018/TT-BGDĐT) and download the annexes for Tiếng Việt, Ngữ văn, Toán, Tự nhiên và Xã hội, Khoa học, Khoa học tự nhiên, Vật lí, Hóa học, Sinh học and Tiếng Anh, plus 13/2022's own text if it has a text version. Save them in docs/standards/vietnam/; the build then works from those files (sha256 recorded), as for Japan.

## 4. Not tested, on purpose

- How well the topic matcher picks Japanese or Chinese statements for English topics across many topics: needs many live runs (one live case per country).
- Senior high elective courses and the other subjects: not built.
- Route sizes before the change: the data is one on-demand chunk, loaded only when a Japan teacher opens the card, so first-load sizes cannot change; only the after build was measured.

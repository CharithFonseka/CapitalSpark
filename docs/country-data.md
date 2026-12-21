# Offline capital quiz country dataset

Contains 195 entries (193 UN member states plus the Holy See/Vatican City and State of Palestine) and exactly 195 SVG flags. Compiled 21 December 2026.

## Use with Vite

Move countries.json and the flags/ directory into your Vite public/ folder. A record's flag field is relative to the directory containing countries.json. Resolve it against the loaded dataset URL. Include countries.json and every SVG in the PWA precache manifest. No online API or CDN is required.

Fields:
- code: lowercase ISO 3166-1 alpha-2 code
- name: country display name
- capital: primary quiz answer
- aliases: additional accepted answers, including alternate names and relevant additional capitals
- enabled: editable selection flag, initially true for the full dataset
- flag: relative path to local 4:3 SVG
- notes: optional context for special capital cases

The matcher should always accept the capital itself as well as the aliases. Normalize accents, punctuation, apostrophes, whitespace and casing. Match complete words or phrases, preferring the longest overlapping phrase (such as East Jerusalem over Jerusalem). Repeated mentions or alternate spellings of the same city count as one answer. Different capital cities in a single utterance are wrong under the quiz rules, even if both are associated with the question country. The aliases are curated quiz defaults. Test them and the canonical names against the actual Vosk vocabulary and child speech before the exhibition. Some countries have official, administrative, legislative, de facto or claimed capitals, as indicated in notes. The operator can adjust accepted answers in settings.

## References

- UN country names and 195-state scope: https://unstats.un.org/unsd/ungegn/sessions/3rd_session_2023/documents/GEGN.2_2023_116_CRP116.pdf
- UN capital and country names (2019): https://digitallibrary.un.org/record/4018686/files/GEGN.2_2019_CRP.131_Rev.1-EN.pdf
- Flags and ISO codes: https://github.com/lipis/flag-icons (npm flag-icons 7.9.0; bundled 4:3 SVGs, MIT license included)
- Equatorial Guinea capital decree: https://www.guineaecuatorialpress.com/index.php/noticias/decreto_ley_por_el_que_se_declara_la_ciudad_de_la_paz_djibloho_capital_de_la_republica_de_guinea_ecuatorial
- Indonesia capital transition: https://en.mkri.id/news/details/2026-10-29/Court_Declares_IKN_Law_Petition_Inadmissible
- South Africa three capitals: https://www.gov.za/about-sa/south-africa-glance-0
- Eswatini and South Africa capitals: https://assets.publishing.service.gov.uk/media/698dcb6843eb912f2e15b351/South_Africa_toponymic_factfile.pdf
- Nauru: https://data.un.org/legacy/en/iso/nr.html
- Switzerland: https://www.aboutswitzerland.eda.admin.ch/en/political-system
- Jerusalem context: https://www.un.org/unispal/en/document/auto-insert-206459
- Sri Lanka acceptance rule: supplied Capital Quiz Stage System requirements (BR-10).

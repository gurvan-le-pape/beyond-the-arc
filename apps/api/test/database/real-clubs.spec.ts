// The real leagues, committees and clubs that the migrations load.
import { openDisposable } from "./disposable";

/** Each query finds the rows that break what its name says. */
const wrong: [what: string, query: string][] = [
  [
    "a club whose code is another league's",
    `SELECT c.code FROM clubs c JOIN committees m ON m.id = c.committee_id
     JOIN leagues l ON l.id = m.league_id WHERE left(c.code, 3) <> l.code`,
  ],
  [
    // Corsica's postcodes start with 20 in both departments, Monaco's with 98.
    "a club whose postcode is another department's",
    `SELECT c.code FROM clubs c JOIN committees m ON m.id = c.committee_id
     WHERE m.code <> CASE
       WHEN c.postcode ~ '^20[01]' THEN '2A' WHEN c.postcode ~ '^20' THEN '2B'
       WHEN c.postcode = '98000' THEN '06' ELSE left(c.postcode, 2) END`,
  ],
  [
    "a committee without a club",
    `SELECT code FROM committees WHERE id NOT IN (SELECT committee_id FROM clubs)`,
  ],
  [
    "a club outside metropolitan France, latitude and longitude swapped or not",
    `SELECT code FROM clubs WHERE latitude NOT BETWEEN 41.3 AND 51.1
     OR longitude NOT BETWEEN -5.2 AND 9.6`,
  ],
  [
    "a town as a postal line writes it",
    `SELECT code, town FROM clubs WHERE town ~* 'cedex|[()]|^ste? ' OR town = upper(town)`,
  ],
  [
    "an address in another postcode",
    `SELECT code FROM clubs WHERE strpos(address, postcode || ' ') = 0`,
  ],
  ["a committee", "SELECT code FROM clubs WHERE name ~* '^(cd|comité)\\M'"],
  [
    // The federation publishes a few: a volunteer's home, where the club gets its post.
    "an address with a person's name or a flat's number",
    `SELECT code FROM clubs WHERE address ~* '\\m(chez|mr|mme|mlle|(app?t|appartement|numéro)\\s*[0-9]*)\\M'
       AND address !~ '84400 APT'`,
  ],
  [
    // The federation gives the clubs of each of these two pairs the same name.
    "a short name that two clubs of a department share",
    `SELECT short_name FROM clubs GROUP BY committee_id, short_name
     HAVING count(*) > 1 AND short_name NOT IN ('Nantes Doulon', 'Montbard')`,
  ],
  [
    "a text with stray spaces",
    `SELECT code FROM clubs
     WHERE concat_ws('|', '', name, short_name, address, town, '') ~ '\\s\\s|\\s\\||\\|\\s'`,
  ],
];

/** Read on the federation's own pages, their position apart. */
const sample = [
  "995 | ARA0074023 | Haute-Savoie | Stella Thonon Basket | Stella Thonon | 12 AVENUE DU GENERAL DE GAULLE, 74200 THONON-LES-BAINS | Thonon-les-Bains | 46.362447 | 6.465603",
  "1225 | BFC0021034 | Côte-d’Or | Basket Olympique Beaunois | BO Beaunois | HOTEL DE VILLE, 21200 BEAUNE | Beaune | 47.030566 | 4.837758",
  "1273 | CVL0036036 | Indre | AS Val de Creuse | Val de Creuse | 9 Place de l'Hôtel de Ville, 36800 SAINT-GAULTIER | Saint-Gaultier | 46.637242 | 1.408436",
  "1507 | CVL0045090 | Loiret | Sermaises Basket Club | Sermaises | SERMAISES BASKET CLUB, 45300 SERMAISES | Sermaises | 48.296058 | 2.208083",
  "2073 | NAQ0040117 | Landes | Basket Club Parentis en Born | Parentis-en-Born | 184 RUE DU CAPCHOT, 40160 PARENTIS-EN-BORN | Parentis-en-Born | 44.355095 | -1.068395",
  "2629 | NAQ0016003 | Charente | Valechel Basket Ball | Valechel | Route du Stade, 16410 DIRAC | Dirac | 45.609400 | 0.236033",
  "3027 | BRE0035108 | Ille-et-Vilaine | Val d’Izé | Val-d’Izé | 14 Rue Jean Leduby, 35450 VAL-D'IZE | Val-d’Izé | 48.180052 | -1.300832",
  "3062 | OCC0031090 | Haute-Garonne | FR Lavernose Lacasse | FR Lavernose Lacasse | PLACE DE LA MAIRIE, 31410 LAVERNOSE-LACASSE | Lavernose-Lacasse | 43.396423 | 1.261803",
  "3345 | NAQ0033010 | Gironde | Biganos Basket Club | Biganos | MAIRIE, 33380 BIGANOS | Biganos | 44.638587 | -0.974528",
  "3484 | ARA0063067 | Puy-de-Dôme | Union Sportive ASM Beaumont Basket-Ball | Beaumont ASM | 85 Boulevard Leon Jouhaux, 63100 CLERMONT-FERRAND | Clermont-Ferrand | 45.786671 | 3.107055",
];

describe("the real leagues, committees and clubs", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  beforeAll(async () => {
    database = await openDisposable("real_clubs");
  }, 60_000);
  afterAll(() => database.close());

  it.each([
    ["leagues", 13, 13],
    ["committees", 96, 96],
    // 3346 and 3498 are removed, and their numbers stay unused.
    ["clubs", 3753, 3755],
  ])("%s are %i, numbered from 1 to %i", async (table, count, max) => {
    const { rows } = await database.client.query(
      `SELECT count(*)::int, min(id), max(id) FROM ${table}`,
    );
    expect(rows).toEqual([{ count, min: 1, max }]);
  });

  it("give each club the number it keeps for good", async () => {
    const { rows } = await database.client.query(
      "SELECT md5(string_agg(id || code, ',' ORDER BY id)) AS numbers FROM clubs",
    );
    expect(rows).toEqual([{ numbers: "aef5eacd983a1e2d1c1be5aa7da7e9b2" }]);
  });

  // Two clubs exchanged would pass every other test. A name corrected by a later migration
  // changes this value.
  it("give no club what is another's", async () => {
    const { rows } = await database.client.query(
      `SELECT md5(string_agg(concat_ws('|', id, committee_id, name, short_name, address,
         postcode, town, latitude, longitude), ',' ORDER BY id)) AS clubs FROM clubs`,
    );
    expect(rows).toEqual([{ clubs: "08d94d3c2ca9df3496cae91a2ac4234f" }]);
  });

  it("give each club its own name, address and place", async () => {
    const { rows } = await database.client.query(
      `SELECT concat_ws(' | ', c.id, c.code, m.name, c.name, c.short_name, c.address, c.town,
         c.latitude, c.longitude) AS club
       FROM clubs c JOIN committees m ON m.id = c.committee_id
       WHERE c.id = ANY ($1) ORDER BY c.id`,
      [sample.map((club) => parseInt(club))],
    );
    expect(rows.map(({ club }: { club: string }) => club)).toEqual(sample);
  });

  it.each(wrong)("hold no row like this: %s", async (_, query) => {
    const { rows } = await database.client.query(query);
    expect(rows).toEqual([]);
  });
});

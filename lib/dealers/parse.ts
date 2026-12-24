import * as XLSX from "xlsx";

export interface DealerSheetRow {
  shopName: string;
  location: string;
  phoneNumber: string;
}

export interface ParsedDealerSheet {
  dealers: DealerSheetRow[];
  /** Rows left out because they have no shop name. */
  skipped: number;
}

/** Header spellings accepted for each column (case, spaces and symbols ignored). */
const COLUMN_NAMES = {
  shopName: ["shopname", "shop", "dealername", "dealer"],
  location: ["location", "place", "city"],
  phoneNumber: ["phonenumber", "phoneno", "phone", "mobilenumber", "mobile"],
};

function normalizeHeader(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z]/g, "");
}

function cellToString(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

/** Reads the first sheet: a header row with shop name, location and phone number. */
export function parseDealersWorkbook(buffer: Buffer): ParsedDealerSheet {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const [header = [], ...rows] = sheet
    ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" })
    : [];

  const headers = header.map(normalizeHeader);
  const columnOf = (names: string[]) =>
    headers.findIndex((name) => names.includes(name));

  const shop = columnOf(COLUMN_NAMES.shopName);
  const location = columnOf(COLUMN_NAMES.location);
  const phone = columnOf(COLUMN_NAMES.phoneNumber);

  if (shop < 0 || location < 0 || phone < 0) {
    throw new Error(
      'The first row needs the columns "Shop Name", "Location" and "Phone Number"'
    );
  }

  // The same shop + phone twice in one file: the last row wins.
  const byKey = new Map<string, DealerSheetRow>();
  let skipped = 0;

  for (const row of rows) {
    const dealer = {
      shopName: cellToString(row[shop]),
      location: cellToString(row[location]),
      phoneNumber: cellToString(row[phone]),
    };
    if (!dealer.shopName) {
      if (dealer.location || dealer.phoneNumber) skipped += 1;
      continue;
    }
    byKey.set(`${dealer.shopName}\n${dealer.phoneNumber}`, dealer);
  }

  if (byKey.size === 0) {
    throw new Error("No dealers found in the file");
  }

  return { dealers: [...byKey.values()], skipped };
}

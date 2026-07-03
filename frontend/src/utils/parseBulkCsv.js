const stripBom = (text) => text.replace(/^\uFEFF/, '');

const splitCsvLine = (line, delimiter = ',') => {
  if (delimiter === '\t') {
    return line.split('\t').map((s) => stripBom(s).trim());
  }

  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      result.push(stripBom(current).trim());
      current = '';
      continue;
    }
    current += ch;
  }
  result.push(stripBom(current).trim());
  return result;
};

const detectDelimiter = (line) => {
  const counts = {
    '\t': (line.match(/\t/g) || []).length,
    ',': (line.match(/,/g) || []).length,
    ';': (line.match(/;/g) || []).length,
  };
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ',';
};

const splitLine = (line, delimiter) => {
  const clean = stripBom(line).trim();
  if (!clean) return [];
  return splitCsvLine(clean, delimiter);
};

const normalizeHeader = (h) =>
  stripBom(h)
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const headerMatches = (header, aliases) =>
  aliases.some((alias) => header === alias || header.startsWith(`${alias} `));

const COLUMN_ALIASES = {
  displayName: ['name', 'student name'],
  email: ['email', 'parul mail id', 'mail id', 'university email'],
  enrollmentNumber: ['enrollment number', 'enrollment no', 'enrollment', 'enrolment number'],
  division: ['division', 'section', 'div'],
  leetcodeUsername: ['leetcode', 'leetcode username', 'leetcode url', 'leetcode profile'],
  // Legacy columns — still recognized when present in older CSV files
  institute: ['institute'],
  academicDepartment: ['department', 'dept'],
  graduationYear: ['graduation year', 'graduationyear', 'grad year', 'batch year', 'year'],
  mobile: ['mobile number', 'mobile', 'phone', 'phone number'],
};

const mapHeaders = (headerCells) => {
  const normalized = headerCells.map((h) => normalizeHeader(h.replace(/^"|"$/g, '')));
  const indexByField = {};

  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    const idx = normalized.findIndex((h) => headerMatches(h, aliases));
    if (idx >= 0) indexByField[field] = idx;
  }

  const hasNewFormat =
    indexByField.displayName != null &&
    indexByField.leetcodeUsername != null &&
    (indexByField.enrollmentNumber != null || indexByField.email != null);

  if (hasNewFormat) return indexByField;

  const legacyName = normalized.findIndex((h) => h === 'name' || h.startsWith('name '));
  const legacyUser = normalized.findIndex(
    (h) => h.includes('leetcode') || h.includes('username')
  );
  if (legacyName >= 0 && legacyUser >= 0) {
    const legacyDiv = normalized.findIndex(
      (h) => headerMatches(h, ['division', 'section'])
    );
    return {
      displayName: legacyName,
      leetcodeUsername: legacyUser,
      ...(legacyDiv >= 0 ? { division: legacyDiv } : {}),
    };
  }

  return null;
};

const cell = (parts, idx) => {
  if (idx == null || idx < 0) return '';
  return stripBom(parts[idx] ?? '')
    .replace(/^"|"$/g, '')
    .trim();
};

const parseRow = (parts, indexByField) => {
  const displayName = cell(parts, indexByField.displayName);
  const leetcodeUsername = cell(parts, indexByField.leetcodeUsername);
  const enrollmentNumber = cell(parts, indexByField.enrollmentNumber);
  const email = cell(parts, indexByField.email);

  if (!displayName && !leetcodeUsername && !enrollmentNumber) return null;

  const graduationRaw = cell(parts, indexByField.graduationYear);
  const graduationYear = graduationRaw ? Number(graduationRaw) : undefined;
  const divisionRaw = cell(parts, indexByField.division);

  const row = {
    displayName: displayName || enrollmentNumber || leetcodeUsername,
    leetcodeUsername,
    enrollmentNumber: enrollmentNumber || undefined,
    email: email || undefined,
    division: divisionRaw || undefined,
  };

  // Pass through legacy fields when present in older CSV formats
  const institute = cell(parts, indexByField.institute);
  const department = cell(parts, indexByField.academicDepartment);
  const mobile = cell(parts, indexByField.mobile);
  if (institute) row.institute = institute;
  if (department) row.academicDepartment = department;
  if (mobile) row.mobile = mobile;
  if (Number.isFinite(graduationYear)) row.graduationYear = graduationYear;

  return row;
};

/** Parse CSV/text bulk enrollment input into student rows */
export const parseBulkCsv = (text) => {
  const lines = stripBom(text)
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return [];

  const delimiter = detectDelimiter(lines[0]);
  const firstParts = splitLine(lines[0], delimiter);
  const indexByField = mapHeaders(firstParts);
  const start = indexByField ? 1 : 0;

  const rows = [];
  for (let i = start; i < lines.length; i++) {
    const parts = splitLine(lines[i], delimiter);

    if (!indexByField) {
      const positional =
        parts.length <= 5
          ? {
              displayName: 0,
              email: 1,
              enrollmentNumber: 2,
              division: 3,
              leetcodeUsername: 4,
            }
          : {
              // Legacy 9-column layout
              institute: 0,
              academicDepartment: 1,
              graduationYear: 2,
              division: 3,
              enrollmentNumber: 4,
              displayName: 5,
              email: 6,
              mobile: 7,
              leetcodeUsername: 8,
            };
      const row = parseRow(parts, positional);
      if (row) rows.push(row);
      continue;
    }

    const row = parseRow(parts, indexByField);
    if (row) rows.push(row);
  }

  return rows;
};

export const SAMPLE_CSV = `Name,Email,Enrollment number,Division (optional),Leetcode
SHINDE VAIBHAV SANJAY,2403031080119@paruluniversity.ac.in,2403031080119,A,https://leetcode.com/u/Vaibhavx_9/
JANE DOE,jane@paruluniversity.ac.in,2403031080120,,janedoe
JOHN SMITH,john@paruluniversity.ac.in,2403031080121,B,john_lc`;

export const SAMPLE_CSV_NOTES = `Optional column:
- Division: leave empty to use the default section below. If filled (e.g. A, B), students appear under that section filter.

Example with division empty:
JANE DOE,jane@paruluniversity.ac.in,2403031080120,,janedoe
                                              ^^ division empty`;

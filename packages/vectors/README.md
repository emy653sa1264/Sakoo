# Cross-language test vectors

Shared by the API (Jest), the admin panel (Vitest) and the mobile app (Dart). All files are UTF-8 JSON without comments. Functions under test receive the raw `input` string, exactly as written.

- `persian-input.json`: array of `{"input": string, "expected": string}`. `normalizeDigits(input)` must equal `expected` (Persian and Arabic-Indic digits become Latin; everything else is untouched, including separators and whitespace).
- `national-id.json`: object with three string arrays.
  - `valid`: Latin-digit IDs for which `isValidIranianNationalId(id)` is true.
  - `invalid`: strings for which `isValidIranianNationalId(id)` is false (repeated digits, bad checksum, wrong length, empty, letters, whitespace).
  - `validAfterNormalization`: Persian/Arabic-Indic digit IDs. `isValidIranianNationalId` normalises digits itself, so it is true for these raw strings too (and for `normalizeDigits(id)`).

`isValidIranianNationalId`, `isValidIranMobile` and `maskNationalId` all normalise digits first. Invalid entries are never trimmed: whitespace, newlines and separators make them invalid.

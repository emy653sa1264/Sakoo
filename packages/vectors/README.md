# Cross-language test vectors

Shared by the API (Jest), the admin panel (Vitest) and the web apps (web-common, Task 17B). All files are UTF-8 JSON without comments. Functions under test receive the raw string exactly as written (no trimming).

All vectors are synthetic. National IDs were generated with the checksum algorithm from obviously artificial bases (`100000000`, `123456789`, ...); none is a real person's code.

All validators normalise Persian (U+06F0-06F9) and Arabic-Indic (U+0660-0669) digits to Latin first; other digit scripts (Bengali, full-width) are NOT converted. Raw inputs longer than 40 UTF-16 code units are rejected immediately by the ID and mobile validators.

- `persian-input.json`: array of entries. `normalizeDigits(input)` must equal `expected`. Everything except the two digit scripts is untouched (separators, whitespace, ZWNJ, other scripts). An entry may instead use the compact form `{"repeat": {"unit": s, "times": n}, "expectedRepeat": {"unit": t, "times": n}}`: the input is `s` repeated `n` times and the expected output `t` repeated `n` times. Tests must expand it.
- `national-id.json`: `{valid, validAfterNormalization, invalid}`, each an array of strings. `isValidIranianNationalId(x)` is true for every `valid` and `validAfterNormalization` entry (the latter use Persian, Arabic-Indic or mixed digits and need normalisation) and false for every `invalid` entry (repeated digits, bad checksum, wrong length, empty, letters, whitespace, trailing newline, over-long). Rule: 10 ASCII digits after normalisation, not all equal, `s = sum d[i]*(10-i)` for i=0..8, `r = s mod 11`, valid iff `(r<2 and d9==r) or (r>=2 and d9==11-r)`.
- `mobile.json`: `{valid, invalid}` string arrays. `isValidIranMobile(x)`: after normalisation matches `^09[0-9]{9}$` over the whole string. `$` must not match before a trailing newline (use `\z`-style / full-string matching in any language).
- `password.json`: `{valid, invalid}` string arrays. `isStrongPassword(x)`: length 8..128 in UTF-16 code units, at least one ASCII letter `[A-Za-z]` and one ASCII digit `[0-9]` (Persian digits and letters do not count).
- `mask.json`: array of `{input, expected}`. `maskNationalId(input)`: after normalisation, if the string is exactly 10 ASCII digits return first 3 + `****` + last 3, otherwise `***`. Only the format is checked, not the checksum. Malformed input is never echoed.

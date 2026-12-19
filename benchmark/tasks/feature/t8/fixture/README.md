# Durations

parseDuration(text) accepts decimal numbers followed by ms, s or min, with
optional whitespace between the number and unit. Digits are required before
and after a decimal point. No signs, exponent notation or other characters
are allowed. Return the exact number of milliseconds as a nonnegative safe
integer. Reject fractional milliseconds, invalid input and values exceeding
Number.MAX_SAFE_INTEGER with RangeError.

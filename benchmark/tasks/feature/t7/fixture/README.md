# Byte sizes

parseSize(text) accepts a string containing a decimal number followed by a
case-sensitive unit B, KB, MB, KiB, or MiB. Optional whitespace may surround the
whole string and separate number and unit. Decimal units use powers of 1000,
binary units powers of 1024. Return the number of bytes as a nonnegative safe
integer. Reject malformed input, fractional byte results, unsupported units,
and values outside the safe integer range with RangeError. Decimal numbers must
have digits before and after a decimal point if one is present. Signs and
exponents are unsupported. Non-string input also throws RangeError.

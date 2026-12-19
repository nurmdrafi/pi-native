# Currency amounts

parseAmount(text) returns an amount in cents as a nonnegative safe integer.
The input must be a string of decimal digits optionally followed by a decimal
point and one or two digits. Leading zeroes are allowed. Whitespace, signs,
exponents and other characters are invalid. Reject invalid input and amounts
whose exact cent value exceeds Number.MAX_SAFE_INTEGER with RangeError.

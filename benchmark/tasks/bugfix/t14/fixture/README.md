# UTC dates

formatDate(date) accepts a valid Date and returns YYYY-MM-DD using UTC fields.
Reject invalid dates with RangeError and values other than Date with TypeError.
Years must be in the range 0000 through 9999, otherwise throw RangeError.
The input Date must remain unchanged.

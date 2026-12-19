# Catalog lookup

lookup(items, id) returns the first item whose id strictly equals the supplied
id, or undefined when no item matches. IDs may be strings or numbers. Do not
mutate the input. The test fixture is checked into the repository. The npm
pretest script regenerates it from data/catalog.json.

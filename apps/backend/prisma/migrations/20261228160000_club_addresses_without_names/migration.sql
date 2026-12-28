-- Nine clubs have a person's name in their address. Only the postcode and the town are
-- kept: they come last, after the last comma.
UPDATE clubs
SET address = regexp_replace(address, '^.*, (?=[0-9]{5} )', '')
WHERE code IN (
  'ARA0073004', 'GES0067035', 'GES0067148', 'HDF0062008', 'IDF0078066',
  'PDL0044194', 'SUD0013071', 'SUD0083056', 'SUD0405108'
);

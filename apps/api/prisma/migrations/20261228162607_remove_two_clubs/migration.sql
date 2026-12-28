SET lock_timeout = '5s';

-- Two entries of the federation that are not to be shown as clubs. Their numbers stay
-- unused, since every other club keeps its own.
DELETE FROM clubs WHERE (id, code) IN ((3346, 'HDF0060007'), (3498, 'ARA0074001'));

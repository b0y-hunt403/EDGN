-- Enables pg_stat_statements for performance baselining and sets a conservative
-- statement timeout so a runaway query cannot exhaust the connection pool.
-- Local development only.

CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

ALTER SYSTEM SET shared_preload_libraries = 'pg_stat_statements';
ALTER SYSTEM SET statement_timeout = '30s';
ALTER SYSTEM SET idle_in_transaction_session_timeout = '60s';
SELECT pg_reload_conf();
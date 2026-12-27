# Local PostgreSQL/PostGIS

This Compose file is for local development. It keeps PostgreSQL 16 + PostGIS 3.4 aligned with the API integration-test image. It binds to localhost by default and stores data in the named `part_timers_db` volume.

## Start and verify

From the repository root:

```sh
docker compose -f infra/docker-compose.yml up -d --wait
docker compose -f infra/docker-compose.yml ps
```

The default connection string is `postgresql://part_timers:part_timers_dev@localhost:5432/part_timers`. You can override `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, and `POSTGRES_PORT` in your environment. These defaults are for local development; never use them for a deployed database.

Confirm PostGIS is enabled:

```sh
docker compose -f infra/docker-compose.yml exec db psql -U part_timers -d part_timers -c "SELECT PostGIS_Version();"
```

The API's current setup commands are in [services/api/README.md](../services/api/README.md). To stop the database, run `docker compose -f infra/docker-compose.yml down`; the named volume retains local data. To deliberately remove the local database and volume, run `docker compose -f infra/docker-compose.yml down -v`.

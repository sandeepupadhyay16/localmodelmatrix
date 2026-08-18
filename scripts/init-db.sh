#!/usr/bin/env bash
set -e

DB_NAME="local_model_benchmarks"
DB_USER="postgres"

echo "=== Initializing Local PostgreSQL Database for LocalModelMatrix ==="

# Check if database already exists, create if not
PGPASSWORD=postgres psql -U $DB_USER -h localhost -tc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1 || \
PGPASSWORD=postgres psql -U $DB_USER -h localhost -c "CREATE DATABASE $DB_NAME;"

echo "✔ Database '$DB_NAME' ready."

# Run Prisma schema push
echo "Pushing Prisma Schema..."
npx prisma db push

echo "Seeding benchmark batteries..."
npx tsx src/services/seed-database.ts

echo "✔ Database initialization complete!"

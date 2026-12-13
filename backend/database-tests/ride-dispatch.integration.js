const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
    TEST_DATABASE_NAME,
    TEST_DEMO_DATE,
    withTestDatabase,
} = require("./helpers/database");

test("connects to the isolated RideDispatch test database with deterministic data", async () => {
    await withTestDatabase(async ({ client, target }) => {
        assert.equal(target.databaseName, TEST_DATABASE_NAME);

        const connection = await client.query(
            "SELECT 1 AS value, current_database() AS database_name",
        );
        assert.equal(connection.rows[0].value, 1);
        assert.equal(connection.rows[0].database_name, TEST_DATABASE_NAME);

        const counts = await client.query(
            `SELECT
                (SELECT count(*)::int FROM users) AS users,
                (SELECT count(*)::int FROM vehicles) AS vehicles,
                (SELECT count(*)::int FROM drivers) AS drivers,
                (SELECT count(*)::int FROM trips WHERE status = 'REQUESTED') AS requested_trips,
                (SELECT count(*)::int FROM trip_activity WHERE event_type = 'CREATED') AS created_activities,
                (SELECT count(*)::int FROM assignment_history) AS assignment_history`,
        );

        assert.deepEqual(counts.rows[0], {
            users: 5,
            vehicles: 3,
            drivers: 3,
            requested_trips: 3,
            created_activities: 3,
            assignment_history: 0,
        });

        const tripDate = await client.query(
            "SELECT count(*)::int AS count FROM trips WHERE scheduled_start::date = $1::date",
            [TEST_DEMO_DATE],
        );
        assert.equal(tripDate.rows[0].count, 3);
    });
});

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-ridedispatch-secret-0123456789";
process.env.JWT_EXPIRES_IN = "1h";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const request = require("supertest");

const app = require("../src/app");
const appPool = require("../src/config/database");
const { authenticate } = require("../src/middleware/authenticate");
const { authorize } = require("../src/middleware/authorize");
const {
    TEST_DATABASE_NAME,
    setupCommittedTestDatabase,
} = require("../database-tests/helpers/database");

let testDatabase;
const testSecret = process.env.JWT_SECRET;

before(async () => {
    testDatabase = await setupCommittedTestDatabase();
    const result = await appPool.query("SELECT current_database() AS database_name");
    assert.equal(result.rows[0].database_name, TEST_DATABASE_NAME);
});

after(async () => {
    if (testDatabase) {
        await testDatabase.close();
    }
    await appPool.end();
});

async function login(username, password) {
    return request(app)
        .post("/api/auth/login")
        .send({ username, password });
}

function tokenFor(payload, options = {}) {
    return jwt.sign(payload, testSecret, {
        algorithm: "HS256",
        expiresIn: "1h",
        ...options,
    });
}

test("AUTH-01 successful dispatcher login", async () => {
    const response = await login("dispatcher1", "Demo@12345");

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.user.username, "dispatcher1");
    assert.equal(response.body.data.user.role, "DISPATCHER");
    assert.equal(response.body.data.user.driverId, null);
    assert.equal(typeof response.body.data.token, "string");
});

test("AUTH-02 successful driver login identifies the driver profile", async () => {
    const response = await login("driver2", "Demo@12345");

    assert.equal(response.status, 200);
    assert.equal(response.body.data.user.username, "driver2");
    assert.equal(response.body.data.user.role, "DRIVER");
    assert.equal(typeof response.body.data.user.driverId, "number");
});

test("AUTH-03 incorrect password and unknown username are indistinguishable", async () => {
    const incorrectPassword = await login("dispatcher1", "incorrect-password");
    const unknownUsername = await login("unknown-user", "incorrect-password");

    assert.equal(incorrectPassword.status, 401);
    assert.equal(unknownUsername.status, 401);
    assert.deepEqual(incorrectPassword.body, unknownUsername.body);
});

test("AUTH-04 invalid or missing login input returns 400", async () => {
    const missing = await request(app).post("/api/auth/login").send({});
    const invalidTypes = await request(app)
        .post("/api/auth/login")
        .send({ username: 123, password: null });

    assert.equal(missing.status, 400);
    assert.equal(invalidTypes.status, 400);
});

test("AUTH-05 login response contains no password hash or plaintext password", async () => {
    const response = await login("dispatcher1", "Demo@12345");
    const serialized = JSON.stringify(response.body);

    assert.equal(response.status, 200);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.data.user, "password_hash"), false);
    assert.equal(serialized.includes("Demo@12345"), false);
    assert.equal(serialized.includes("password_hash"), false);
});

test("AUTH-06 missing authentication token returns 401", async () => {
    const response = await request(app).get("/api/auth/me");

    assert.equal(response.status, 401);
});

test("AUTH-07 malformed, invalid, and expired JWTs return 401", async () => {
    const malformed = await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer not-a-jwt");
    const expiredToken = tokenFor(
        { sub: "1", userId: 1, role: "DISPATCHER" },
        { expiresIn: -1 },
    );
    const expired = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${expiredToken}`);

    assert.equal(malformed.status, 401);
    assert.equal(expired.status, 401);
});

test("AUTH-08 modified payload and invalid signature are rejected", async () => {
    const loginResponse = await login("dispatcher1", "Demo@12345");
    const originalToken = loginResponse.body.data.token;
    const [, encodedPayload, signature] = originalToken.split(".");
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    payload.role = "DRIVER";
    const modifiedPayloadToken = `${originalToken.split(".")[0]}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${signature}`;
    const invalidSignatureToken = jwt.sign(
        { sub: "1", userId: 1, role: "DISPATCHER" },
        "different-test-secret-01234567890123456789",
        { algorithm: "HS256", expiresIn: "1h" },
    );

    const modifiedPayload = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${modifiedPayloadToken}`);
    const invalidSignature = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${invalidSignatureToken}`);

    assert.equal(modifiedPayload.status, 401);
    assert.equal(invalidSignature.status, 401);
});

test("AUTH-09 authenticated profile retrieval returns the current safe profile", async () => {
    const loginResponse = await login("driver1", "Demo@12345");
    const response = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${loginResponse.body.data.token}`);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data.user, loginResponse.body.data.user);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.data.user, "password_hash"), false);
});

test("AUTH-10 role middleware allows dispatchers and forbids drivers", async () => {
    const dispatcherOnlyApp = express();
    dispatcherOnlyApp.get(
        "/dispatcher-only",
        authenticate,
        authorize("DISPATCHER"),
        (req, res) => res.status(200).json({ success: true, userId: req.user.id }),
    );

    const dispatcher = await login("dispatcher1", "Demo@12345");
    const driver = await login("driver1", "Demo@12345");
    const allowed = await request(dispatcherOnlyApp)
        .get("/dispatcher-only")
        .set("Authorization", `Bearer ${dispatcher.body.data.token}`);
    const forbidden = await request(dispatcherOnlyApp)
        .get("/dispatcher-only")
        .set("Authorization", `Bearer ${driver.body.data.token}`);

    assert.equal(allowed.status, 200);
    assert.equal(forbidden.status, 403);
});

test("AUTH-11 nonexistent authenticated user returns 401", async () => {
    const token = tokenFor({ sub: "999999", userId: 999999, role: "DISPATCHER" });
    const response = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${token}`);

    assert.equal(response.status, 401);
});

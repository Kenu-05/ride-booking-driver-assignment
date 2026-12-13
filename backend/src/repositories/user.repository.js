const pool = require("../config/database");

async function findUserForLogin(username) {
    const result = await pool.query(
        `SELECT
            u.id,
            u.full_name,
            u.username,
            u.password_hash,
            u.role,
            d.id AS driver_id
         FROM users AS u
         LEFT JOIN drivers AS d ON d.user_id = u.id
         WHERE u.username = $1`,
        [username],
    );

    return result.rows[0] || null;
}

module.exports = { findUserForLogin };

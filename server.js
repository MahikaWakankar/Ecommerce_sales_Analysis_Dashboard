const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.static("public")); // serve your HTML/CSS/JS from /public

// MySQL connection: load credentials from config.json (root) or env vars, fallback to defaults
let config = {};
const configPath = path.join(__dirname, 'config.json');
try {
  const raw = fs.readFileSync(configPath, 'utf8');
  if (raw && raw.trim().length) config = JSON.parse(raw);
} catch (err) {
  console.warn(`Could not read or parse config.json at ${configPath}. Will use environment vars or defaults.`);
}

const dbConfig = {
  host: process.env.DB_HOST || (config.mysql && config.mysql.host) || 'localhost',
  user: process.env.DB_USER || (config.mysql && config.mysql.user) || 'root',
  password: process.env.DB_PASSWORD || (config.mysql && config.mysql.password) || '',
  database: process.env.DB_NAME || (config.mysql && config.mysql.database) || 'ecommerce'
};

// avoid printing sensitive info like password
console.log('\u2139\ufe0f DB config:', { host: dbConfig.host, user: dbConfig.user, database: dbConfig.database });

const db = mysql.createConnection(dbConfig);

// ✅ Check connection
db.connect(err => {
  if (err) {
    console.error("MySQL connection failed:", err);
  } else {
    console.log("✅ MySQL connected.");
  }
});

/* ================================
   API ROUTES
================================ */

// 📊 Revenue Trends
app.get("/api/revenue/:days", (req, res) => {
  const days = req.params.days;
  const query = `
    SELECT DATE(order_date) AS date,
           COUNT(*) AS orders,
           SUM(total_amount) AS revenue,
           AVG(total_amount) AS avg_order_value
    FROM orders
    WHERE order_date >= NOW() - INTERVAL ? DAY
    GROUP BY DATE(order_date)
    ORDER BY date;
  `;
  db.query(query, [days], (err, results) => {
    if (err) throw err;
    res.json(results);
  });
});

// 🏆 Top Products by Category
app.get("/api/top-products/:days/:category", (req, res) => {
  const { days, category } = req.params;
  let query = `
    SELECT p.product_name,
           SUM(oi.quantity) AS total_sold
    FROM order_items oi
    JOIN products p ON oi.product_id = p.product_id
    JOIN orders o ON oi.order_id = o.order_id
    WHERE o.order_date >= NOW() - INTERVAL ? DAY
  `;
  let params = [days];
  if (category !== "all") {
    query += " AND LOWER(p.category) = ?";
    params.push(category.toLowerCase());
  }
  query += `
    GROUP BY p.product_name
    ORDER BY total_sold DESC
    LIMIT 10;
  `;
  db.query(query, params, (err, results) => {
    if (err) throw err;
    res.json(results);
  });
});

// 👥 Customer Types (New vs Repeat)
app.get("/api/customers/:days", (req, res) => {
  const days = req.params.days;
  const query = `
    WITH customer_orders AS (
      SELECT customer_id, COUNT(*) AS order_count
      FROM orders
      WHERE order_date >= NOW() - INTERVAL ? DAY
      GROUP BY customer_id
    )
    SELECT CASE WHEN order_count = 1 THEN 'New Customer'
                ELSE 'Repeat Customer'
           END AS customer_type,
           COUNT(*) AS count
    FROM customer_orders
    GROUP BY customer_type;
  `;
  db.query(query, [days], (err, results) => {
    if (err) throw err;
    res.json(results);
  });
});

// 💰 Customer Lifetime Value (Top 20)
app.get("/api/clv", (req, res) => {
  const query = `
    SELECT CONCAT(c.first_name, ' ', c.last_name) AS customer_name,
           COUNT(o.order_id) AS total_orders,
           SUM(o.total_amount) AS lifetime_value,
           AVG(o.total_amount) AS avg_order_value,
           MIN(o.order_date) AS first_order,
           MAX(o.order_date) AS last_order
    FROM customers c
    JOIN orders o ON c.customer_id = o.customer_id
    GROUP BY c.customer_id
    ORDER BY lifetime_value DESC
    LIMIT 20;
  `;
  db.query(query, (err, results) => {
    if (err) throw err;
    res.json(results);
  });
});

// 📈 Metrics (Revenue, Orders, AOV, Repeat %)
app.get("/api/metrics/:days", (req, res) => {
  const days = req.params.days;

  const queries = {
    totalRevenue: `
      SELECT SUM(total_amount) AS total
      FROM orders
      WHERE order_date >= NOW() - INTERVAL ? DAY;
    `,
    totalOrders: `
      SELECT COUNT(*) AS count
      FROM orders
      WHERE order_date >= NOW() - INTERVAL ? DAY;
    `,
    repeatCustomers: `
      WITH customer_orders AS (
        SELECT customer_id, COUNT(*) AS order_count
        FROM orders
        WHERE order_date >= NOW() - INTERVAL ? DAY
        GROUP BY customer_id
      )
      SELECT ROUND(
        COUNT(CASE WHEN order_count > 1 THEN 1 END) * 100.0 / COUNT(*), 1
      ) AS repeat_percentage
      FROM customer_orders;
    `
  };

  let results = {};

  db.query(queries.totalRevenue, [days], (err, revenueRes) => {
    if (err) throw err;
    results.totalRevenue = revenueRes[0].total || 0;

    db.query(queries.totalOrders, [days], (err, ordersRes) => {
      if (err) throw err;
      results.totalOrders = ordersRes[0].count || 0;
      results.avgOrderValue = results.totalOrders > 0 ? results.totalRevenue / results.totalOrders : 0;

      db.query(queries.repeatCustomers, [days], (err, repeatRes) => {
        if (err) throw err;
        results.repeatCustomers = repeatRes[0].repeat_percentage || 0;

        res.json(results);
      });
    });
  });
});

/* ================================
   START SERVER
================================ */
const PORT = 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});

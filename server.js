const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const app = express();
const port = process.env.PORT || 3000;
const dataDir = path.join(__dirname, 'data');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir);
}

const db = new sqlite3.Database(path.join(dataDir, 'crm.db'));

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function recordHistory(entity, entityId, action, payload) {
  const changedAt = new Date().toISOString();
  db.run(
    `INSERT INTO history (entity, entityId, action, payload, changedAt) VALUES (?, ?, ?, ?, ?)`,
    [entity, entityId, action, JSON.stringify(payload || {}), changedAt],
  );
}

function ensureTables() {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT DEFAULT 'user',
        createdAt TEXT
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        status TEXT DEFAULT 'active',
        notes TEXT,
        createdAt TEXT,
        updatedAt TEXT
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customerId INTEGER,
        description TEXT,
        amount REAL DEFAULT 0,
        status TEXT DEFAULT 'pending',
        createdAt TEXT,
        updatedAt TEXT,
        FOREIGN KEY(customerId) REFERENCES customers(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity TEXT,
        entityId INTEGER,
        action TEXT,
        payload TEXT,
        changedAt TEXT
      )
    `);

    db.get('SELECT COUNT(1) AS count FROM users', (err, row) => {
      if (!err && row.count === 0) {
        db.run(
          `INSERT INTO users (username, password, role, createdAt) VALUES (?, ?, ?, ?)`,
          ['admin', 'admin', 'admin', new Date().toISOString()],
        );
      }
    });
  });
}

ensureTables();

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'username and password are required' });
  }

  db.get('SELECT id, username, role FROM users WHERE username = ? AND password = ?', [username, password], (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'database error' });
    }
    if (!user) {
      return res.status(401).json({ error: 'invalid credentials' });
    }

    res.json({ user });
  });
});

app.get('/api/customers', (req, res) => {
  db.all('SELECT * FROM customers ORDER BY updatedAt DESC, createdAt DESC', (err, rows) => {
    if (err) return res.status(500).json({ error: 'database error' });
    res.json(rows);
  });
});

app.get('/api/customers/:id', (req, res) => {
  db.get('SELECT * FROM customers WHERE id = ?', [req.params.id], (err, customer) => {
    if (err) return res.status(500).json({ error: 'database error' });
    if (!customer) return res.status(404).json({ error: 'customer not found' });
    res.json(customer);
  });
});

app.post('/api/customers', (req, res) => {
  const { name, email, phone, status, notes } = req.body;
  const createdAt = new Date().toISOString();

  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }

  db.run(
    `INSERT INTO customers (name, email, phone, status, notes, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [name, email || '', phone || '', status || 'active', notes || '', createdAt, createdAt],
    function (err) {
      if (err) return res.status(500).json({ error: 'database error' });
      const customerId = this.lastID;
      recordHistory('customer', customerId, 'created', { name, email, phone, status, notes });
      db.get('SELECT * FROM customers WHERE id = ?', [customerId], (err2, customer) => {
        if (err2) return res.status(500).json({ error: 'database error' });
        res.json(customer);
      });
    },
  );
});

app.put('/api/customers/:id', (req, res) => {
  const { name, email, phone, status, notes } = req.body;
  const updatedAt = new Date().toISOString();
  const id = req.params.id;

  db.run(
    `UPDATE customers SET name = ?, email = ?, phone = ?, status = ?, notes = ?, updatedAt = ? WHERE id = ?`,
    [name, email, phone, status, notes, updatedAt, id],
    function (err) {
      if (err) return res.status(500).json({ error: 'database error' });
      if (this.changes === 0) return res.status(404).json({ error: 'customer not found' });
      recordHistory('customer', id, 'updated', { name, email, phone, status, notes });
      db.get('SELECT * FROM customers WHERE id = ?', [id], (err2, customer) => {
        if (err2) return res.status(500).json({ error: 'database error' });
        res.json(customer);
      });
    },
  );
});

app.delete('/api/customers/:id', (req, res) => {
  const id = req.params.id;
  db.get('SELECT * FROM customers WHERE id = ?', [id], (err, customer) => {
    if (err) return res.status(500).json({ error: 'database error' });
    if (!customer) return res.status(404).json({ error: 'customer not found' });

    db.run('DELETE FROM customers WHERE id = ?', [id], function (err2) {
      if (err2) return res.status(500).json({ error: 'database error' });
      recordHistory('customer', id, 'deleted', customer);
      res.json({ success: true });
    });
  });
});

app.get('/api/orders', (req, res) => {
  const sql = `
    SELECT orders.*, customers.name AS customerName
    FROM orders
    LEFT JOIN customers ON orders.customerId = customers.id
    ORDER BY orders.updatedAt DESC, orders.createdAt DESC
  `;
  db.all(sql, (err, rows) => {
    if (err) return res.status(500).json({ error: 'database error' });
    res.json(rows);
  });
});

app.get('/api/orders/:id', (req, res) => {
  db.get('SELECT * FROM orders WHERE id = ?', [req.params.id], (err, order) => {
    if (err) return res.status(500).json({ error: 'database error' });
    if (!order) return res.status(404).json({ error: 'order not found' });
    res.json(order);
  });
});

app.post('/api/orders', (req, res) => {
  const { customerId, description, amount, status } = req.body;
  const createdAt = new Date().toISOString();

  if (!customerId || !description) {
    return res.status(400).json({ error: 'customerId and description are required' });
  }

  db.run(
    `INSERT INTO orders (customerId, description, amount, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)`,
    [customerId, description, parseFloat(amount) || 0, status || 'pending', createdAt, createdAt],
    function (err) {
      if (err) return res.status(500).json({ error: 'database error' });
      const orderId = this.lastID;
      recordHistory('order', orderId, 'created', { customerId, description, amount, status });
      db.get('SELECT * FROM orders WHERE id = ?', [orderId], (err2, order) => {
        if (err2) return res.status(500).json({ error: 'database error' });
        res.json(order);
      });
    },
  );
});

app.put('/api/orders/:id', (req, res) => {
  const { customerId, description, amount, status } = req.body;
  const updatedAt = new Date().toISOString();
  const id = req.params.id;

  db.run(
    `UPDATE orders SET customerId = ?, description = ?, amount = ?, status = ?, updatedAt = ? WHERE id = ?`,
    [customerId, description, parseFloat(amount) || 0, status || 'pending', updatedAt, id],
    function (err) {
      if (err) return res.status(500).json({ error: 'database error' });
      if (this.changes === 0) return res.status(404).json({ error: 'order not found' });
      recordHistory('order', id, 'updated', { customerId, description, amount, status });
      db.get('SELECT * FROM orders WHERE id = ?', [id], (err2, order) => {
        if (err2) return res.status(500).json({ error: 'database error' });
        res.json(order);
      });
    },
  );
});

app.delete('/api/orders/:id', (req, res) => {
  const id = req.params.id;
  db.get('SELECT * FROM orders WHERE id = ?', [id], (err, order) => {
    if (err) return res.status(500).json({ error: 'database error' });
    if (!order) return res.status(404).json({ error: 'order not found' });

    db.run('DELETE FROM orders WHERE id = ?', [id], function (err2) {
      if (err2) return res.status(500).json({ error: 'database error' });
      recordHistory('order', id, 'deleted', order);
      res.json({ success: true });
    });
  });
});

app.get('/api/history', (req, res) => {
  db.all('SELECT * FROM history ORDER BY changedAt DESC LIMIT 200', (err, rows) => {
    if (err) return res.status(500).json({ error: 'database error' });
    res.json(rows.map(row => ({
      ...row,
      payload: row.payload ? JSON.parse(row.payload) : {},
    })));
  });
});

app.get('/api/dashboard', (req, res) => {
  const stats = {};

  db.serialize(() => {
    db.get('SELECT COUNT(1) AS totalClients FROM customers', (err, row) => {
      stats.totalClients = err ? 0 : row.totalClients;
    });

    db.get('SELECT COUNT(1) AS activeClients FROM customers WHERE status = "active"', (err, row) => {
      stats.activeClients = err ? 0 : row.activeClients;
    });

    db.get('SELECT COUNT(1) AS totalOrders FROM orders', (err, row) => {
      stats.totalOrders = err ? 0 : row.totalOrders;
    });

    db.get('SELECT SUM(amount) AS revenue FROM orders WHERE status = "completed"', (err, row) => {
      stats.revenue = err ? 0 : row.revenue || 0;
    });

    db.get('SELECT COUNT(1) AS pendingOrders FROM orders WHERE status = "pending"', (err, row) => {
      stats.pendingOrders = err ? 0 : row.pendingOrders;
    });

    db.all('SELECT status, COUNT(1) AS count FROM customers GROUP BY status', (err, rows) => {
      stats.clientsByStatus = err ? [] : rows;

      db.all('SELECT status, COUNT(1) AS count FROM orders GROUP BY status', (err2, orderStatusRows) => {
        stats.ordersByStatus = err2 ? [] : orderStatusRows;
        res.json(stats);
      });
    });
  });
});

app.get('/api/customers/status', (req, res) => {
  db.all('SELECT status, COUNT(1) AS count FROM customers GROUP BY status', (err, rows) => {
    if (err) return res.status(500).json({ error: 'database error' });
    res.json(rows);
  });
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`CRM server running at http://localhost:${port}`);
});
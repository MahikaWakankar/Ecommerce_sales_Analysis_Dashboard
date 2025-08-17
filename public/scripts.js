// ---------------------- CONFIG ----------------------
const charts = {};
const categorySelect = document.getElementById("category");
const timeRangeSelect = document.getElementById("timeRange");
const refreshBtn = document.getElementById("refreshBtn");
const loadingEl = document.getElementById("loading");
const dashboardEl = document.getElementById("dashboard");
const metricsEl = document.getElementById("metrics");
const tablesEl = document.getElementById("tables");

// Static categories (adjust to your DB values if needed)
const CATEGORIES = ["all", "Electronics", "Clothing", "Home & Garden", "Sports", "Books", "Beauty"];

// ---------------------- HELPERS ----------------------
function $num(n, digits = 2) {
  if (n === null || n === undefined || isNaN(n)) return "0";
  const num = Number(n);
  return num.toLocaleString(undefined, { maximumFractionDigits: digits });
}
function $currency(n) {
  if (n === null || n === undefined || isNaN(n)) return "$0";
  return "$" + Number(n).toLocaleString();
}
function showLoading(show) {
  loadingEl.style.display = show ? "block" : "none";
  dashboardEl.style.display = show ? "none" : "grid";
  metricsEl.style.display = show ? "none" : "grid";
  tablesEl.style.display = show ? "none" : "block";
}
function destroyChart(key) {
  if (charts[key]) { charts[key].destroy(); delete charts[key]; }
}

// ---------------------- API CALLS ----------------------
async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return await res.json();
}

async function loadMetrics(days) {
  const data = await getJSON(`/api/metrics/${days}`);
  document.getElementById("totalRevenue").textContent = $currency(data.totalRevenue || 0);
  document.getElementById("totalOrders").textContent = $num(data.totalOrders || 0, 0);
  document.getElementById("avgOrderValue").textContent = $currency(data.avgOrderValue || 0);
  document.getElementById("repeatCustomers").textContent = `${$num(data.repeatCustomers || 0, 1)}%`;
}

async function loadRevenue(days) {
  const rows = await getJSON(`/api/revenue/${days}`);
  const labels = rows.map(r => r.date);
  const values = rows.map(r => Number(r.revenue || 0));
  const ctx = document.getElementById("revenueChart").getContext("2d");
  destroyChart("revenue");

  charts.revenue = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: "Daily Revenue",
        data: values,
        fill: true,
        borderWidth: 2,
        borderColor: "rgba(102,126,234,1)",
        backgroundColor: "rgba(102,126,234,0.15)",
        tension: 0.35
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: (v) => "$" + Number(v).toLocaleString() }
        }
      }
    }
  });
}

async function loadTopProducts(days, category) {
  const safeCat = (category || "all").toLowerCase();
  const rows = await getJSON(`/api/top-products/${days}/${encodeURIComponent(safeCat)}`);
  const labels = rows.map(r => r.product_name);
  const values = rows.map(r => Number(r.total_sold || 0));
  const ctx = document.getElementById("productsChart").getContext("2d");
  destroyChart("products");

  charts.products = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Units Sold",
        data: values,
        borderWidth: 1,
        backgroundColor: "rgba(102,126,234,0.85)",
        borderColor: "rgba(102,126,234,1)"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

async function loadCustomerTypes(days) {
  const rows = await getJSON(`/api/customers/${days}`);
  // Ensure predictable order
  const map = { "New Customer": 0, "Repeat Customer": 0 };
  rows.forEach(r => map[r.customer_type] = Number(r.count || 0));

  const labels = ["New Customer", "Repeat Customer"];
  const values = labels.map(l => map[l]);

  const ctx = document.getElementById("customersChart").getContext("2d");
  destroyChart("customers");

  charts.customers = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        data: values,
        borderWidth: 2,
        borderColor: "#fff",
        backgroundColor: ["#667eea", "#764ba2"]
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" } }
    }
  });
}

async function loadCLV() {
  const rows = await getJSON(`/api/clv`);

  // Chart
  const labels = rows.map(r => r.customer_name);
  const values = rows.map(r => Number(r.lifetime_value || 0));
  const ctx = document.getElementById("clvChart").getContext("2d");
  destroyChart("clv");

  charts.clv = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Lifetime Value",
        data: values,
        borderWidth: 1,
        backgroundColor: "rgba(118,75,162,0.85)",
        borderColor: "rgba(118,75,162,1)"
      }]
    },
    options: {
      indexAxis: "y", // horizontal bars in Chart.js v3
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { callback: (v) => "$" + Number(v).toLocaleString() }
        }
      }
    }
  });

  // Table
  const tbody = document.getElementById("clvTableBody");
  tbody.innerHTML = rows.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${r.customer_name}</td>
      <td>${$num(r.total_orders || 0, 0)}</td>
      <td>${$currency(r.lifetime_value || 0)}</td>
      <td>${$currency(r.avg_order_value || 0)}</td>
      <td>${r.first_order ? r.first_order.toString().slice(0,10) : "-"}</td>
      <td>${r.last_order ? r.last_order.toString().slice(0,10) : "-"}</td>
    </tr>
  `).join("");
}

// ---------------------- UI INIT ----------------------
function populateCategories() {
  categorySelect.innerHTML = "";
  CATEGORIES.forEach(cat => {
    const opt = document.createElement("option");
    opt.value = cat.toLowerCase();
    opt.textContent = cat === "all" ? "All Categories" : cat;
    categorySelect.appendChild(opt);
  });
  categorySelect.value = "all";
}

async function refreshDashboard() {
  try {
    showLoading(true);
    const days = timeRangeSelect.value;
    const category = categorySelect.value;

    await Promise.all([
      loadMetrics(days),
      loadRevenue(days),
      loadTopProducts(days, category),
      loadCustomerTypes(days),
      loadCLV()
    ]);

    showLoading(false);
  } catch (err) {
    console.error(err);
    loadingEl.textContent = "Error loading data. Check server and DB.";
  }
}

function bindEvents() {
  refreshBtn.addEventListener("click", refreshDashboard);
  timeRangeSelect.addEventListener("change", refreshDashboard);
  categorySelect.addEventListener("change", refreshDashboard);
}

document.addEventListener("DOMContentLoaded", () => {
  populateCategories();
  bindEvents();
  refreshDashboard();
});

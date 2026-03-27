const loginSection = document.getElementById('loginSection');
const appSection = document.getElementById('appSection');
const userInfo = document.getElementById('userInfo');
const messageBox = document.createElement('div');
const loginForm = document.getElementById('loginForm');
const logoutButton = document.getElementById('logoutButton');
const navButtons = document.querySelectorAll('.tabs button[data-section]');

const sections = {
  dashboard: document.getElementById('dashboardSection'),
  customers: document.getElementById('customersSection'),
  orders: document.getElementById('ordersSection'),
  history: document.getElementById('historySection'),
};

const customerForm = document.getElementById('customerForm');
const orderForm = document.getElementById('orderForm');
const customersTable = document.getElementById('customersTable');
const ordersTable = document.getElementById('ordersTable');
const historyTable = document.getElementById('historyTable');
const orderCustomerId = document.getElementById('orderCustomerId');

const summary = {
  totalClients: document.getElementById('totalClients'),
  activeClients: document.getElementById('activeClients'),
  totalOrders: document.getElementById('totalOrders'),
  revenue: document.getElementById('revenue'),
  pendingOrders: document.getElementById('pendingOrders'),
  clientStatusList: document.getElementById('clientStatusList'),
  orderStatusList: document.getElementById('orderStatusList'),
};

function apiFetch(path, options) {
  return fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  }).then(async response => {
    const data = await response.json().catch(() => null);
    if (!response.ok) throw data || { error: 'Erro de requisição' };
    return data;
  });
}

function showMessage(text, type = 'info') {
  messageBox.textContent = text;
  messageBox.className = `message ${type}`;
  if (!messageBox.parentElement) document.body.prepend(messageBox);
  setTimeout(() => messageBox.remove(), 4000);
}

function setActiveSection(sectionKey) {
  Object.keys(sections).forEach(key => {
    sections[key].classList.toggle('hidden', key !== sectionKey);
    const button = document.querySelector(`.tabs button[data-section="${key}"]`);
    if (button) button.classList.toggle('active', key === sectionKey);
  });
}

function setUser(user) {
  localStorage.setItem('crmUser', JSON.stringify(user));
  userInfo.textContent = `Logado como ${user.username}`;
  loginSection.classList.add('hidden');
  appSection.classList.remove('hidden');
  setActiveSection('dashboard');
  loadDashboard();
  loadCustomers();
  loadOrders();
  loadHistory();
}

function logout() {
  localStorage.removeItem('crmUser');
  userInfo.textContent = '';
  loginSection.classList.remove('hidden');
  appSection.classList.add('hidden');
}

function initializeApp() {
  const savedUser = localStorage.getItem('crmUser');
  if (savedUser) {
    setUser(JSON.parse(savedUser));
  }
}

loginForm.addEventListener('submit', event => {
  event.preventDefault();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value.trim();

  apiFetch('/api/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
    .then(data => setUser(data.user))
    .catch(error => showMessage(error.error || 'Falha no login', 'error'));
});

logoutButton.addEventListener('click', logout);
navButtons.forEach(button => {
  button.addEventListener('click', () => setActiveSection(button.dataset.section));
});

customerForm.addEventListener('submit', event => {
  event.preventDefault();
  const id = document.getElementById('customerId').value;
  const payload = {
    name: document.getElementById('customerName').value.trim(),
    email: document.getElementById('customerEmail').value.trim(),
    phone: document.getElementById('customerPhone').value.trim(),
    status: document.getElementById('customerStatus').value,
    notes: document.getElementById('customerNotes').value.trim(),
  };

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/customers/${id}` : '/api/customers';

  apiFetch(url, { method, body: JSON.stringify(payload) })
    .then(() => {
      showMessage('Cliente salvo com sucesso', 'success');
      customerForm.reset();
      document.getElementById('customerId').value = '';
      loadCustomers();
      loadDashboard();
    })
    .catch(error => showMessage(error.error || 'Erro ao salvar cliente', 'error'));
});

orderForm.addEventListener('submit', event => {
  event.preventDefault();
  const id = document.getElementById('orderId').value;
  const payload = {
    customerId: parseInt(orderCustomerId.value, 10),
    description: document.getElementById('orderDescription').value.trim(),
    amount: parseFloat(document.getElementById('orderAmount').value),
    status: document.getElementById('orderStatus').value,
  };

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/orders/${id}` : '/api/orders';

  apiFetch(url, { method, body: JSON.stringify(payload) })
    .then(() => {
      showMessage('Pedido salvo com sucesso', 'success');
      orderForm.reset();
      document.getElementById('orderId').value = '';
      loadOrders();
      loadDashboard();
    })
    .catch(error => showMessage(error.error || 'Erro ao salvar pedido', 'error'));
});

function fillCustomerOptions(customers) {
  orderCustomerId.innerHTML = customers
    .map(customer => `<option value="${customer.id}">${customer.name}</option>`)
    .join('');
}

function loadCustomers() {
  apiFetch('/api/customers')
    .then(customers => {
      customersTable.innerHTML = customers
        .map(customer => `
          <tr>
            <td>${customer.name}</td>
            <td>${customer.status}</td>
            <td>${customer.email || '-'}</td>
            <td>${customer.phone || '-'}</td>
            <td class="actions">
              <button data-action="edit" data-id="${customer.id}">Editar</button>
              <button data-action="delete" data-id="${customer.id}">Excluir</button>
            </td>
          </tr>
        `)
        .join('');

      fillCustomerOptions(customers);
      customersTable.querySelectorAll('button[data-action="edit"]').forEach(button => {
        button.addEventListener('click', () => editCustomer(button.dataset.id, customers));
      });
      customersTable.querySelectorAll('button[data-action="delete"]').forEach(button => {
        button.addEventListener('click', () => deleteCustomer(button.dataset.id));
      });
    })
    .catch(() => showMessage('Erro ao carregar clientes', 'error'));
}

function editCustomer(id, customers) {
  const customer = customers.find(item => item.id === parseInt(id, 10));
  if (!customer) return;
  document.getElementById('customerId').value = customer.id;
  document.getElementById('customerName').value = customer.name;
  document.getElementById('customerEmail').value = customer.email;
  document.getElementById('customerPhone').value = customer.phone;
  document.getElementById('customerStatus').value = customer.status;
  document.getElementById('customerNotes').value = customer.notes;
  setActiveSection('customers');
}

function deleteCustomer(id) {
  if (!confirm('Deseja excluir este cliente?')) return;
  apiFetch(`/api/customers/${id}`, { method: 'DELETE' })
    .then(() => {
      showMessage('Cliente excluído', 'success');
      loadCustomers();
      loadDashboard();
    })
    .catch(error => showMessage(error.error || 'Erro ao excluir cliente', 'error'));
}

function loadOrders() {
  apiFetch('/api/orders')
    .then(orders => {
      ordersTable.innerHTML = orders
        .map(order => `
          <tr>
            <td>${order.customerName || 'Sem cliente'}</td>
            <td>${order.description}</td>
            <td>R$ ${Number(order.amount).toFixed(2)}</td>
            <td>${order.status}</td>
            <td class="actions">
              <button data-action="edit" data-id="${order.id}">Editar</button>
              <button data-action="delete" data-id="${order.id}">Excluir</button>
            </td>
          </tr>
        `)
        .join('');

      ordersTable.querySelectorAll('button[data-action="edit"]').forEach(button => {
        button.addEventListener('click', () => editOrder(button.dataset.id, orders));
      });
      ordersTable.querySelectorAll('button[data-action="delete"]').forEach(button => {
        button.addEventListener('click', () => deleteOrder(button.dataset.id));
      });
    })
    .catch(() => showMessage('Erro ao carregar pedidos', 'error'));
}

function editOrder(id, orders) {
  const order = orders.find(item => item.id === parseInt(id, 10));
  if (!order) return;
  document.getElementById('orderId').value = order.id;
  orderCustomerId.value = order.customerId;
  document.getElementById('orderDescription').value = order.description;
  document.getElementById('orderAmount').value = order.amount;
  document.getElementById('orderStatus').value = order.status;
  setActiveSection('orders');
}

function deleteOrder(id) {
  if (!confirm('Deseja excluir este pedido?')) return;
  apiFetch(`/api/orders/${id}`, { method: 'DELETE' })
    .then(() => {
      showMessage('Pedido excluído', 'success');
      loadOrders();
      loadDashboard();
    })
    .catch(error => showMessage(error.error || 'Erro ao excluir pedido', 'error'));
}

function loadHistory() {
  apiFetch('/api/history')
    .then(history => {
      historyTable.innerHTML = history
        .map(item => `
          <tr>
            <td>${new Date(item.changedAt).toLocaleString()}</td>
            <td>${item.entity}</td>
            <td>${item.action}</td>
            <td><pre>${JSON.stringify(item.payload)}</pre></td>
          </tr>
        `)
        .join('');
    })
    .catch(() => showMessage('Erro ao carregar histórico', 'error'));
}

function loadDashboard() {
  apiFetch('/api/dashboard')
    .then(data => {
      summary.totalClients.textContent = data.totalClients;
      summary.activeClients.textContent = data.activeClients;
      summary.totalOrders.textContent = data.totalOrders;
      summary.revenue.textContent = `R$ ${Number(data.revenue).toFixed(2)}`;
      summary.pendingOrders.textContent = data.pendingOrders;

      summary.clientStatusList.innerHTML = (data.clientsByStatus || [])
        .map(item => `<li>${item.status}: ${item.count}</li>`)
        .join('') || '<li>Nenhum cliente cadastrado</li>';

      summary.orderStatusList.innerHTML = (data.ordersByStatus || [])
        .map(item => `<li>${item.status}: ${item.count}</li>`)
        .join('') || '<li>Nenhum pedido cadastrado</li>';
    })
    .catch(() => showMessage('Erro ao carregar dashboard', 'error'));
}

initializeApp();
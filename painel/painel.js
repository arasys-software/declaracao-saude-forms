const $ = id => document.getElementById(id);
const form = $("company-form");
const fields = form.elements;
const previewFrame = $("preview-frame");
const parameters = new URLSearchParams(location.search);
const beneficiarySlug = parameters.get("empresa");
const requestedDesign = parameters.get("design");
const design = ["central", "assistente"].includes(requestedDesign) ? requestedDesign : "";
const storageKey = "vida-e-saude-painel-demo-v2" + (design ? "-comparacao" : "");
const healthForm = "formulario-original-local.html";
const domain = "tenhavidaesaude.com.br";
const statuses = { active: "Ativo", paused: "Pausado", expired: "Vencido", closed: "Encerrado" };
const filters = { all: "Todos", active: "Ativos", paused: "Pausados", expired: "Vencidos", closed: "Encerrados" };
const documents = {
  identity: "Documento do titular (RG ou CNH)",
  relationship: "Comprovante de vínculo com o titular",
  address: "Comprovante de residência"
};
const sinpolLogo = "../base-original/site-no-ar/logos/sinpol-am-97m9p.png";
const base = {
  name: "", cnpj: "", logo: "", sender: "", welcome: "", dependents: 7,
  documents: ["identity"], emails: [], expiry: "", status: "active"
};
const exampleLinks = [
  { ...base, id: "amazon-copy", slug: "amazon-copy-urf3h", name: "AMAZONAS COPIADORAS LTDA", example: true },
  { ...base, id: "sinpol-am", slug: "sinpol-am-97m9p", name: "SINPOL-AM", logo: "sinpol-am", example: true }
];
const comparisonLinks = [
  { id: "ipe", slug: "empresa-ipe-aaaaa", name: "Empresa Ipê", sender: "RH da Empresa Ipê" },
  { id: "aroeira", slug: "instituto-aroeira-bbbbb", name: "Instituto Aroeira", status: "paused" },
  { id: "jatoba", slug: "cooperativa-jatoba-ccccc", name: "Cooperativa Jatobá", expiry: "2024-12-31" },
  { id: "samauma", slug: "grupo-samauma-ddddd", name: "Grupo Samaúma", status: "closed" }
].map(link => ({ ...base, ...link, example: true }));

const PAINEL_API = "https://ornzjesebcztlsatwbaq.supabase.co/functions/v1/ds-painel";
const sessao = { email: "", codigo: "" };
let cache = [];
async function chamar(action, extra = {}) {
  const r = await fetch(PAINEL_API, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, email: sessao.email, codigo: sessao.codigo, ...extra }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || "Falha de comunicação. Tente de novo.");
  return j;
}
const mockApi = {
  list() { return cache; },
  async login(email, codigo) {
    sessao.email = email.trim().toLowerCase();
    sessao.codigo = codigo;
    await chamar("entrar");
    cache = (await chamar("listar")).empresas;
    return true;
  },
  async save(company) {
    const { empresa } = await chamar("salvar", { empresa: company });
    cache = [empresa, ...cache.filter(e => e.slug !== empresa.slug)];
    return empresa;
  },
  async setStatus(id, status) {
    const { empresa } = await chamar("status", { slug: id, status });
    cache = cache.map(e => e.slug === empresa.slug ? empresa : e);
    return empresa;
  },
  async remove(id) {
    await chamar("remover", { slug: id });
    cache = cache.filter(e => e.slug !== id);
  }
};

let current;
let logo = "";
let logoRead = 0;
let logoLoading = false;
let snapshot;
let filter = "all";
let toastTimer;
let previewReady = false;
let previewLoad = 0;
let lastPreviewConfig = "";

function makeElement(tag, className, textContent) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (textContent !== undefined) element.textContent = textContent;
  return element;
}

function makeButton(text, className, handler) {
  const button = makeElement("button", className, text);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function makeLogo(source, alt) {
  const image = makeElement("img");
  image.src = source;
  image.alt = alt;
  return image;
}

function makeCheck(text, checked) {
  const label = makeElement("label", "check");
  const input = makeElement("input");
  input.type = "checkbox";
  input.checked = checked;
  label.append(input, makeElement("span", "", text));
  return label;
}

function normalize(text) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function createCompanySlug(name, entries) {
  const prefix = normalize(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 45).replace(/-$/, "");
  const alphabet = "abcdefghijklmnopqrstuvwxyz23456789";
  let slug;
  do {
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(5)), byte => alphabet[byte % alphabet.length]).join("");
    slug = (prefix || "empresa") + "-" + suffix;
  } while (entries.some(entry => entry.slug === slug));
  return slug;
}

function todayInManaus() {
  const date = new Intl.DateTimeFormat("en", {
    timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const part = type => date.find(item => item.type === type).value;
  return [part("year"), part("month"), part("day")].join("-");
}

function statusOf(company) {
  if (company.status !== "closed" && company.expiry && company.expiry < todayInManaus()) return "expired";
  return company.status;
}

function statusBadge(company) {
  const status = statusOf(company);
  const badge = makeElement("span", "status", statuses[status]);
  badge.dataset.status = status;
  return badge;
}

function formatDate(date) {
  return date.split("-").reverse().join("/");
}

function digits(text) {
  return text.replace(/\D/g, "");
}

function maskCnpj(value) {
  return digits(value).slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2}\.\d{3})(\d)/, "$1.$2")
    .replace(/(\.\d{3})(\d)/, "$1/$2")
    .replace(/(\/\d{4})(\d)/, "$1-$2");
}

function validCnpj(value) {
  const cnpj = digits(value);
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;
  function checkDigit(length) {
    const sum = [...cnpj.slice(0, length)].reduce((total, digit, index) => {
      const weight = (length - index - 1) % 8 + 2;
      return total + Number(digit) * weight;
    }, 0);
    return sum % 11 < 2 ? 0 : 11 - sum % 11;
  }
  return cnpj.endsWith(String(checkDigit(12)) + String(checkDigit(13)));
}

function announce(text) {
  const toast = $("announcement");
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3600);
}

function showDirectory(focus = false) {
  current = null;
  logoRead++;
  logoLoading = false;
  closePreview();
  $("editor").hidden = true;
  $("directory").hidden = false;
  renderDirectory();
  if (focus) $("new-company").focus();
  window.scrollTo(0, 0);
}

function renderDirectory() {
  const companies = mockApi.list();
  const query = normalize($("search").value.trim());
  const numbers = digits(query);
  const cnpjSearch = /^[\d./-]+$/.test(query) && numbers;
  const entries = companies.filter(company => normalize(company.name).includes(query)
    || (cnpjSearch && digits(company.cnpj).includes(numbers)));

  $("filters").replaceChildren(...Object.entries(filters).map(([key, label]) => {
    const total = entries.filter(company => key === "all" || statusOf(company) === key).length;
    const button = makeButton(label, "plain", () => {
      filter = key;
      renderDirectory();
      $("filters").querySelector('[aria-pressed="true"]').focus();
    });
    button.append(makeElement("small", "", total));
    button.setAttribute("aria-pressed", filter === key);
    return button;
  }));

  const rows = entries.filter(company => filter === "all" || statusOf(company) === filter).map(company => {
    const row = makeElement("article", "company-row");
    const title = makeElement("div");
    title.append(makeElement("h3", "", company.name), makeElement("small", "", company.cnpj || "Cadastro de exemplo"));
    const actions = makeElement("div", "row-actions");
    actions.append(makeButton("Configurar", "plain", () => openEditor(company)));
    if (statusOf(company) === "active") {
      actions.append(makeButton("Compartilhar", "secondary", () => share(company)));
    }
    row.append(title, statusBadge(company), makeElement("small", "", company.expiry ? "Até " + formatDate(company.expiry) : "Sem vencimento"), actions);
    return row;
  });
  $("company-list").replaceChildren(...(rows.length ? rows : [makeElement("p", "empty", "Nenhuma empresa encontrada.")]));
}

function openEditor(company) {
  current = company || { ...base };
  form.reset();
  for (const field of [fields.name, fields.cnpj, fields.emails]) field.setCustomValidity("");
  fields.cnpj.required = !current.example;
  logo = current.logo;
  logoLoading = false;
  logoRead++;
  for (const key of ["name", "cnpj", "sender", "welcome", "dependents", "expiry"]) {
    fields[key].value = current[key];
  }
  fields.emails.value = current.emails.join("\n");
  $("documents").replaceChildren(...Object.entries(documents).map(([key, label]) => {
    const check = makeCheck(label, current.documents.includes(key));
    check.firstElementChild.name = "document";
    check.firstElementChild.value = key;
    return check;
  }));
  snapshot = JSON.stringify(readForm());
  $("save-company").textContent = current.id ? "Salvar alterações" : "Gerar link de teste";
  $("editor-title").textContent = current.id ? current.name : "Nova empresa";
  $("form-error").textContent = "";
  $("logo-error").textContent = "";
  $("directory").hidden = true;
  $("editor").hidden = false;
  renderControls();
  restartPreview();
  updatePreview();
  window.scrollTo(0, 0);
  $("editor-title").tabIndex = -1;
  $("editor-title").focus({ preventScroll: true });
}

function readForm() {
  const values = new FormData(form);
  const value = name => values.get(name).trim();
  return {
    ...current,
    name: value("name"),
    cnpj: value("cnpj"),
    sender: value("sender"),
    welcome: value("welcome"),
    dependents: Number(value("dependents")),
    expiry: value("expiry"),
    emails: [...new Set(value("emails").split(/[,\n]+/).map(email => email.trim()).filter(Boolean))],
    documents: values.getAll("document"),
    logo
  };
}

function updatePreview() {
  $("logo-thumb").replaceChildren(...(logo ? [makeLogo(logo === "sinpol-am" ? sinpolLogo : logo, "Logo selecionada")] : []));
  $("logo-thumb").hidden = !logo;
  $("remove-logo").hidden = !logo;
  sendPreviewConfig();
}

function restartPreview() {
  previewReady = false;
  lastPreviewConfig = "";
  $("preview-pending").hidden = true;
  previewFrame.src = healthForm + "?sessao=" + ++previewLoad;
}

function closePreview() {
  previewReady = false;
  previewFrame.removeAttribute("src");
}

function sendPreviewConfig() {
  if (!current || !previewReady) return;
  const company = publicCompanyConfig(readForm());
  const serialized = JSON.stringify(company);
  if (serialized === lastPreviewConfig) return;
  lastPreviewConfig = serialized;
  // A origem do iframe é opaca. A comunicação se limita à janela desta prévia.
  previewFrame.contentWindow.postMessage({ type: "ds-preview-config", company }, "*");
}

function publicCompanyConfig(company) {
  const { name, slug, sender, welcome, dependents, documents, logo } = company;
  return { name, slug, sender, welcome, dependents, documents, logo };
}

function showBeneficiary(slug) {
  document.body.dataset.view = "beneficiary";
  document.title = "Declaração de Saúde · Demonstração";
  $("login").hidden = true;
  $("beneficiary-view").hidden = false;
  const frame = $("beneficiary-frame");

  function activeCompany() {
    const company = mockApi.list().find(entry => entry.slug === slug);
    return company && statusOf(company) === "active" ? company : null;
  }

  frame.addEventListener("load", () => {
    const company = activeCompany();
    frame.contentWindow.postMessage({
      type: "ds-preview-config", mode: "beneficiary", company: company ? publicCompanyConfig(company) : null
    }, "*");
  });
  window.addEventListener("message", event => {
    if (event.source !== frame.contentWindow || event.data?.type !== "ds-demo-check-link") return;
    frame.contentWindow.postMessage({ type: "ds-demo-link-status", active: !!activeCompany() }, "*");
  });
  frame.src = healthForm;
}

previewFrame.addEventListener("load", () => {
  if (!current || !previewFrame.hasAttribute("src")) return;
  previewReady = true;
  lastPreviewConfig = "";
  sendPreviewConfig();
});
$("restart-preview").addEventListener("click", restartPreview);
window.addEventListener("message", event => {
  if (current && event.source === previewFrame.contentWindow && event.data?.type === "ds-preview-pending") {
    $("preview-pending").hidden = false;
  }
});

function confirmAction(title, description, action) {
  const dialog = $("confirm-dialog");
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = description;
  $("confirm-action").textContent = action;
  dialog.returnValue = "";
  dialog.showModal();
  dialog.querySelector('[value="cancel"]').focus();
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "accept"), { once: true });
  });
}

async function leaveEditor() {
  if (logoLoading || JSON.stringify(readForm()) !== snapshot) {
    const confirmed = await confirmAction("Descartar alterações?", "As alterações desta edição serão perdidas.", "Descartar");
    if (!confirmed) return;
  }
  showDirectory(true);
}

function renderControls() {
  const controls = $("link-controls");
  controls.hidden = !current.id;
  $("share-existing").hidden = !current.id || statusOf(current) !== "active";
  if (!current.id) return;
  const actions = [statusBadge(current)];
  if (current.status !== "closed") {
    const paused = current.status === "paused";
    if (statusOf(current) !== "expired") {
      actions.push(makeButton(paused ? "Reativar link" : "Pausar link", "secondary", () => {
        changeStatus(paused ? "active" : "paused");
      }));
    }
    actions.push(makeButton("Encerrar link", "plain", async () => {
      const confirmed = await confirmAction("Encerrar link?", "Este link de teste ficará encerrado em definitivo.", "Encerrar link");
      if (confirmed) changeStatus("closed");
    }));
  }
  actions.push(makeButton("Remover da lista", "plain", async () => {
    const confirmed = await confirmAction("Remover da lista?",
      "A empresa sai da lista do painel e o link fica encerrado. As declarações já enviadas continuam guardadas.", "Remover");
    if (!confirmed) return;
    try {
      await mockApi.remove(current.id);
      current = null;
      showDirectory(true);
      announce("Empresa removida da lista.");
    } catch {
      announce("Não foi possível remover. Tente de novo.");
    }
  }));
  controls.replaceChildren(...actions);
}

async function changeStatus(status) {
  const pristine = JSON.stringify(readForm()) === snapshot;
  try {
    current = await mockApi.setStatus(current.id, status);
    snapshot = pristine ? JSON.stringify(readForm()) : JSON.stringify({ ...JSON.parse(snapshot), status });
    renderControls();
    $("link-controls").tabIndex = -1;
    $("link-controls").focus();
    announce({ active: "Link reativado.", paused: "Link pausado.", closed: "Link encerrado." }[status]);
  } catch {
    announce("Não foi possível salvar o status. Tente de novo.");
  }
}

function share(company) {
  const url = company.url || ("https://declaracao.tenhavidaesaude.com.br/" + company.slug);
  /* link local da demonstração (não usado em produção)
  localUrl.search = "";
  localUrl.hash = "";
  localUrl.searchParams.set("empresa", company.slug);
  if (design) localUrl.searchParams.set("design", design);
  */
  const sender = company.sender || company.name;
  $("share-note").textContent = "Link oficial da empresa. Envie o link ou o QR Code para o RH ou o sindicato.";
  $("share-url").value = url;
  $("open-beneficiary").href = url;
  $("share-message").value = "Olá! " + sender
    + " encaminhou sua Declaração de Saúde. Use o link abaixo para preencher o formulário.\n"
    + url + (company.expiry ? "\n\nPreencha até " + formatDate(company.expiry) + "." : "");
  const code = qrcode(0, "M");
  code.addData(url);
  code.make();
  const size = code.getModuleCount();
  const scale = 6;
  const margin = 4;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = (size + 2 * margin) * scale;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (code.isDark(row, col)) context.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
    }
  }
  const image = canvas.toDataURL("image/png");
  $("qr-image").replaceChildren(makeLogo(image, "QR Code do link de demonstração"));
  $("download-qr").href = image;
  $("share-feedback").textContent = "";
  $("share-dialog").showModal();
}

async function copy(id, success) {
  const field = $(id);
  try {
    await navigator.clipboard.writeText(field.value);
  } catch {
    field.focus();
    field.select();
    if (!document.execCommand("copy")) {
      $("share-feedback").textContent = "Texto selecionado. Use Ctrl+C para copiar.";
      return;
    }
  }
  $("share-feedback").textContent = success;
}

const login = $("login-form");
login.addEventListener("submit", async event => {
  event.preventDefault();
  const email = login.elements.email.value;
  if (!/^[^\s@]+@tenhavidaesaude\.com\.br$/i.test(email.trim())) {
    $("login-error").textContent = "Use um e-mail @" + domain + ".";
    login.elements.email.focus();
    return;
  }
  try {
    await mockApi.login(email, login.elements.codigo.value);
  } catch (e) {
    $("login-error").textContent = e.message;
    return;
  }
  $("login-error").textContent = "";
  $("login").hidden = true;
  $("logout").hidden = false;
  $("panel").hidden = false;
  showDirectory(true);
});
$("logout").addEventListener("click", async () => {
  if (current && (logoLoading || JSON.stringify(readForm()) !== snapshot)) {
    const confirmed = await confirmAction("Sair da demonstração?", "As alterações desta edição serão perdidas.", "Sair");
    if (!confirmed) return;
  }
  current = null;
  logoRead++;
  logoLoading = false;
  closePreview();
  $("panel").hidden = true;
  $("logout").hidden = true;
  $("login").hidden = false;
  login.reset();
  login.elements.email.focus();
});
$("search").addEventListener("input", renderDirectory);
$("new-company").addEventListener("click", () => openEditor());
$("back-list").addEventListener("click", leaveEditor);
$("cancel-edit").addEventListener("click", leaveEditor);
$("share-existing").addEventListener("click", () => share(current));
$("copy-url").addEventListener("click", () => copy("share-url", "Link copiado."));
$("copy-message").addEventListener("click", () => copy("share-message", "Mensagem copiada."));
$("share-dialog").querySelector("[data-close]").addEventListener("click", () => $("share-dialog").close());

for (let number = 0; number <= 7; number++) fields.dependents.add(new Option(String(number), number));
fields.name.addEventListener("input", () => fields.name.setCustomValidity(""));
fields.cnpj.addEventListener("input", () => {
  fields.cnpj.value = maskCnpj(fields.cnpj.value);
  fields.cnpj.setCustomValidity("");
});
fields.emails.addEventListener("input", () => fields.emails.setCustomValidity(""));
form.addEventListener("input", event => {
  if (event.target !== $("logo-input")) updatePreview();
});
$("remove-logo").addEventListener("click", () => {
  logo = "";
  logoRead++;
  logoLoading = false;
  $("logo-input").value = "";
  $("logo-error").textContent = "";
  updatePreview();
  $("logo-input").focus();
});
$("logo-input").addEventListener("change", () => {
  const input = $("logo-input");
  const file = input.files[0];
  const request = ++logoRead;
  logoLoading = false;
  $("logo-error").textContent = "";
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 500 * 1024) {
    $("logo-error").textContent = "Selecione um PNG, JPG ou WebP de até 500 KB.";
    input.value = "";
    return;
  }
  logoLoading = true;
  const reader = new FileReader();
  function fail() {
    if (logoRead !== request) return;
    logoLoading = false;
    input.value = "";
    $("logo-error").textContent = "O arquivo não pôde ser lido como imagem.";
  }
  reader.addEventListener("error", fail);
  reader.addEventListener("load", async () => {
    const image = makeLogo(reader.result, "");
    try {
      await image.decode();
    } catch {
      fail();
      return;
    }
    if (logoRead !== request) return;
    logo = reader.result;
    logoLoading = false;
    $("form-error").textContent = "";
    updatePreview();
  });
  reader.readAsDataURL(file);
});

function validateCompany(company) {
  $("form-error").textContent = "";
  if (logoLoading) {
    $("form-error").textContent = "Aguarde o carregamento da logo.";
    return false;
  }
  if (!company.name) {
    fields.name.setCustomValidity("Informe o nome da empresa.");
    fields.name.reportValidity();
    return false;
  }
  if ((!company.example || company.cnpj) && !validCnpj(company.cnpj)) {
    fields.cnpj.setCustomValidity("Informe um CNPJ numérico válido.");
    fields.cnpj.reportValidity();
    return false;
  }
  const invalidEmail = company.emails.find(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (invalidEmail) {
    fields.emails.setCustomValidity("Confira este endereço: " + invalidEmail);
    fields.emails.reportValidity();
    return false;
  }
  return true;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const company = readForm();
  if (!validateCompany(company)) return;
  let saved;
  try {
    $("save-company").disabled = true;
    saved = await mockApi.save(company);
  } catch (e) {
    $("form-error").textContent = e.message;
    $("save-company").disabled = false;
    return;
  }
  $("save-company").disabled = false;
  if (!company.id) {
    filter = "all";
    $("search").value = "";
    showDirectory(true);
    if (statusOf(saved) === "active") share(saved);
    else announce("Empresa criada com link vencido.");
  } else {
    current = saved;
    snapshot = JSON.stringify(readForm());
    $("editor-title").textContent = saved.name;
    renderControls();
    announce("Alterações salvas.");
  }
});



$("esqueci").addEventListener("click", async () => {
  const email = login.elements.email.value.trim();
  if (!/^[^\s@]+@tenhavidaesaude\.com\.br$/i.test(email)) {
    $("login-error").textContent = "Digite o seu e-mail @tenhavidaesaude.com.br e clique de novo em Esqueci o código.";
    login.elements.email.focus();
    return;
  }
  $("esqueci").disabled = true;
  try {
    sessao.email = email.toLowerCase();
    await chamar("esqueci");
    $("login-error").textContent = "Enviamos o código para " + email + ". Confira a caixa de entrada e o spam.";
  } catch (e) {
    $("login-error").textContent = e.message;
  } finally {
    $("esqueci").disabled = false;
  }
});

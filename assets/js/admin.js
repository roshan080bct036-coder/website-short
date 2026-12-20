(function () {
  "use strict";

  var STORAGE_KEY = "portfolioDraft";            // read by main.js in the preview frame
  var VERSION_KEY = "portfolioDraftVersion";     // published version the draft started from
  var UNCHANGED = "unchanged";
  // In the order they appear on the website. "page" is the element id in index.html.
  var SECTIONS = [
    { id: "home", label: "Top of the page", description: "Your name, photo and introduction. Visitors see this first." },
    { id: "about", label: "About", page: "about", description: "Your biography, education, training and positions." },
    { id: "research", label: "Research", page: "research", description: "The research topics you work on." },
    { id: "fieldwork", label: "Fieldwork and languages", page: "fieldwork", description: "The languages you have worked on, in groups." },
    { id: "projects", label: "Projects", page: "projects", description: "Your selected projects." },
    { id: "publications", label: "Publications", page: "publications", description: "Books, articles, reports and conference papers. The newest year is always shown first." },
    { id: "teaching", label: "Teaching", page: "teaching", description: "What you teach and supervise." },
    { id: "contact", label: "Contact", page: "contact", description: "How people can reach you." },
    { id: "settings", label: "Colours and settings", description: "Colours, menu, footer and other things you will rarely need to change." }
  ];
  var original = null;   // content as currently published
  var version = "";      // identifies the published content on the server
  var state = null;      // content being edited
  var started = false;
  var liveCheck = 0;
  var activeSection = "home";
  var openRows = {};     // list path -> index of the entry that is unfolded
  var publicationQuery = "";
  var undoStack = [];
  var fieldCounter = 0;
  var previewTimer = 0;
  var $ = function (selector, context) { return (context || document).querySelector(selector); };
  var make = function (tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  };

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function loadDraft() {
    try {
      if (localStorage.getItem(VERSION_KEY) === UNCHANGED) return null;
      var saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return null;
      var parsed = JSON.parse(saved);
      return parsed && typeof parsed === "object" && Array.isArray(parsed.publications) ? parsed : null;
    } catch (error) { return null; }
  }

  function getPath(path) {
    return path.split(".").reduce(function (value, key) { return value == null ? undefined : value[key]; }, state);
  }

  function setPath(path, value) {
    var parts = path.split(".");
    var target = state;
    for (var i = 0; i < parts.length - 1; i += 1) {
      if (!target[parts[i]] || typeof target[parts[i]] !== "object") target[parts[i]] = {};
      target = target[parts[i]];
    }
    target[parts[parts.length - 1]] = value;
    saveDraft();
    queuePreview();
  }

  function checkpoint() {
    undoStack.push(clone(state));
    if (undoStack.length > 25) undoStack.shift();
    $("#undoButton").disabled = false;
    $("#toast").hidden = true;
  }

  function saveDraft() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(VERSION_KEY, isChanged() ? version : UNCHANGED);
      setStatus(isChanged() ? "You have changes that are not on the website yet" : "The website is up to date");
    } catch (error) {
      setStatus("This browser cannot keep your changes. Publish them before you leave.", true);
    }
    refreshToolbar();
  }

  function isChanged() { return JSON.stringify(state) !== JSON.stringify(original); }

  function setStatus(text, isError) {
    var status = $("#saveStatus");
    status.classList.toggle("is-error", Boolean(isError));
    status.classList.toggle("is-waiting", !isError && isChanged());
    status.lastElementChild.textContent = text;
  }

  function refreshToolbar() {
    var changed = isChanged();
    $("#publishButton").disabled = !changed;
    $("#discardButton").disabled = !changed;
    $("#undoButton").disabled = !undoStack.length;
  }

  function queuePreview() {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(function () {
      var frame = $("#sitePreview");
      var scroll = 0;
      try { scroll = frame.contentWindow.scrollY; } catch (error) { /* not loaded yet */ }
      frame.onload = function () {
        connectPreview(frame.contentDocument);
        frame.contentWindow.scrollTo({ top: scroll, behavior: "instant" });
      };
      frame.src = "index.html?draftPreview=" + Date.now();
    }, 350);
  }

  // Clicking a part of the preview opens the form for it.
  function connectPreview(page) {
    var style = page.createElement("style");
    style.textContent = "main section, footer { cursor: pointer } main section:hover, footer:hover { outline: 3px dashed #a24b37; outline-offset: -5px }";
    page.head.appendChild(style);
    page.addEventListener("click", function (event) {
      var link = event.target.closest("a");
      if (link) event.preventDefault();
      if (event.target.closest("button")) return; // filters and menus keep working
      var target = link && link.closest("header, footer") ? (link.getAttribute("href") || "").slice(1) : "";
      var part = event.target.closest("main section, footer, header");
      if (!part) return;
      var id = SECTIONS.some(function (section) { return section.page === (target || part.id); }) ? target || part.id
        : part.tagName === "FOOTER" ? "settings" : "home";
      openSection(id, Boolean(target));
    });
  }

  function openSection(id, movePreview) {
    activeSection = id;
    renderNav();
    renderEditor();
    $("#editorPane").scrollTop = 0;
    if (!movePreview) return;
    var page = $("#sitePreview").contentDocument;
    var section = currentSection();
    if (!page) return;
    if (section.page) page.getElementById(section.page).scrollIntoView({ behavior: "instant" });
    else $("#sitePreview").contentWindow.scrollTo({ top: id === "settings" ? page.body.scrollHeight : 0, behavior: "instant" });
  }

  function currentSection() {
    return SECTIONS.find(function (section) { return section.id === activeSection; });
  }

  function heading(container) {
    var item = currentSection();
    var header = make("header", "editor-heading");
    header.append(make("h1", "", item.label), make("p", "", item.description));
    container.appendChild(header);
    if (!item.page) return;
    var visible = field(container, "Show this part on the website", state.visibility[item.page] !== false, {
      type: "checkbox", onChange: function (value) { setPath("visibility." + item.page, value); renderNav(); }
    });
    visible.classList.add("section-switch");
    textField(makeFieldGrid(container), "Heading", "sectionTitles." + item.page);
  }

  function subhead(container, text, help) {
    container.appendChild(make("h2", "editor-subhead", text));
    if (help) container.appendChild(make("p", "editor-help", help));
  }

  function textField(grid, label, path, options) {
    return field(grid, label, getPath(path), Object.assign({
      wide: true, onChange: function (value) { setPath(path, value); }
    }, options));
  }

  function showToast(text) {
    $("#toastText").textContent = text;
    $("#toast").hidden = false;
  }

  function field(container, label, value, options) {
    options = options || {};
    var wrap = make("div", "admin-field" + (options.wide ? " admin-field--wide" : ""));
    if (options.type === "checkbox") {
      var checkLabel = make("label", "admin-field__check");
      var check = document.createElement("input");
      check.type = "checkbox";
      check.checked = Boolean(value);
      check.addEventListener("input", checkpoint, { once: true });
      check.addEventListener("change", function () { options.onChange(check.checked); });
      checkLabel.append(check, make("span", "", label));
      wrap.appendChild(checkLabel);
      container.appendChild(wrap);
      return wrap;
    }

    var controlId = "adminField" + (++fieldCounter);
    var labelElement = make("label", "admin-field__label", label);
    labelElement.htmlFor = controlId;
    var control;
    if (options.type === "textarea") {
      control = document.createElement("textarea");
    } else if (options.type === "select") {
      control = document.createElement("select");
      options.options.forEach(function (option) {
        var optionNode = make("option", "", option.label);
        optionNode.value = option.value;
        control.appendChild(optionNode);
      });
    } else {
      control = document.createElement("input");
      control.type = options.type || "text";
    }
    control.id = controlId;
    control.value = value == null ? "" : value;
    if (options.placeholder) control.placeholder = options.placeholder;
    if (options.min != null) control.min = options.min;
    if (options.step != null) control.step = options.step;
    control.addEventListener("input", checkpoint, { once: true });
    control.addEventListener("input", function () {
      var next = options.type === "number" ? Number(control.value) : control.value;
      options.onChange(next);
    });
    if (options.type === "url") control.addEventListener("change", function () {
      // "www.example.com" would otherwise become a broken link
      var address = control.value.trim();
      if (address && !/^[a-z][a-z0-9+.-]*:/i.test(address)) address = "https://" + address;
      if (address !== control.value) { control.value = address; options.onChange(address); }
    });
    wrap.appendChild(labelElement);
    if (options.help) {
      var help = make("span", "admin-field__help", options.help);
      help.id = controlId + "Help";
      control.setAttribute("aria-describedby", help.id);
      wrap.appendChild(help);
    }
    wrap.appendChild(control);
    container.appendChild(wrap);
    return wrap;
  }

  function makeFieldGrid(parent) {
    var grid = make("div", "field-grid");
    parent.appendChild(grid);
    return grid;
  }

  // "Move up", "Move down" and "Delete" for one entry of a list.
  function rowButtons(path, index, getName) {
    var bar = make("div", "row__buttons");
    var length = getPath(path).length;
    function add(text, disabled, className, change) {
      var button = make("button", "button button--small" + className, text);
      button.type = "button";
      button.disabled = disabled;
      button.setAttribute("aria-label", text + ": " + getName());
      button.addEventListener("click", function () {
        checkpoint();
        var items = getPath(path).slice();
        change(items);
        setPath(path, items);
        renderNav();
        renderEditor();
      });
      bar.appendChild(button);
    }
    function move(step) {
      return function (items) {
        items.splice(index + step, 0, items.splice(index, 1)[0]);
        if (openRows[path] === index) openRows[path] = index + step;
      };
    }
    if (path !== "publications") { // always sorted by year on the website
      add("Move up", index === 0, "", move(-1));
      add("Move down", index === length - 1, "", move(1));
    }
    add("Delete", false, " button--delete", function (items) {
      var name = getName();
      items.splice(index, 1);
      delete openRows[path];
      window.setTimeout(function () { showToast("Deleted: " + name); });
    });
    return bar;
  }

  // One foldable entry. fill(body, setTitle) builds the form when it is open.
  function foldRow(list, path, index, title, subtitle, fill) {
    var open = openRows[path] === index;
    var row = make("div", "row" + (open ? " is-open" : ""));
    var toggle = make("button", "row__toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", String(open));
    var text = make("span", "row__text");
    var titleNode = make("span", "row__title", title || "(empty)");
    text.appendChild(titleNode);
    if (subtitle && !open) text.appendChild(make("span", "row__subtitle", subtitle));
    toggle.append(text, make("span", "row__action", open ? "Close" : "Edit"));
    toggle.addEventListener("click", function () {
      if (open) delete openRows[path]; else openRows[path] = index;
      renderEditor();
    });
    row.appendChild(toggle);
    if (open) {
      var body = make("div", "row__body");
      fill(body, function (value) { title = value; titleNode.textContent = value || "(empty)"; });
      body.appendChild(rowButtons(path, index, function () { return title || "empty entry"; }));
      row.appendChild(body);
    }
    list.appendChild(row);
  }

  function addButton(parent, text, path, value) {
    var add = make("button", "button button--add", "+ " + text);
    add.type = "button";
    add.addEventListener("click", function () {
      checkpoint();
      var items = getPath(path) || [];
      setPath(path, items.concat([clone(value)]));
      openRows[path] = items.length;
      renderNav();
      renderEditor();
      // put the cursor in the new entry
      var lists = Array.prototype.filter.call(document.querySelectorAll("[data-list]"), function (list) { return list.dataset.list === path; });
      var control = lists.length && lists[0].lastElementChild.querySelector("input, textarea");
      if (control) control.focus();
    });
    parent.appendChild(add);
  }

  function makeRows(parent, path) {
    var list = make("div", "rows");
    list.dataset.list = path;
    parent.appendChild(list);
    if (!(getPath(path) || []).length) list.appendChild(make("p", "empty-state", "Nothing here yet."));
    return list;
  }

  // fields[0] is the title shown when the entry is folded.
  function objectList(parent, path, addText, fields, subtitleKey) {
    var list = makeRows(parent, path);
    (getPath(path) || []).forEach(function (item, index) {
      foldRow(list, path, index, item[fields[0].key], item[subtitleKey || fields[1].key], function (body, setTitle) {
        var grid = makeFieldGrid(body);
        fields.forEach(function (config, position) {
          textField(grid, config.label, path + "." + index + "." + config.key, {
            type: config.type, options: config.options, help: config.help, wide: !config.half,
            onChange: function (value) {
              setPath(path + "." + index + "." + config.key, value);
              if (position === 0) setTitle(value);
            }
          });
        });
      });
    });
    var empty = {};
    fields.forEach(function (config) { empty[config.key] = config.options ? config.options[0].value : ""; });
    addButton(parent, addText, path, empty);
  }

  function stringList(parent, path, label, addText, multiline) {
    var list = makeRows(parent, path);
    (getPath(path) || []).forEach(function (value, index) {
      var row = make("div", "list-row" + (multiline ? "" : " list-row--line"));
      var control = make(multiline ? "textarea" : "input", "list-input");
      control.value = value;
      control.setAttribute("aria-label", label + " " + (index + 1));
      control.addEventListener("input", checkpoint, { once: true });
      control.addEventListener("input", function () { setPath(path + "." + index, control.value); });
      row.append(control, rowButtons(path, index, function () { return label + " " + (index + 1); }));
      list.appendChild(row);
    });
    addButton(parent, addText, path, "");
  }

  function renderHome(container) {
    var steps = make("ol", "steps");
    ["Choose a part from the list, or click it in the preview.",
      "Change the text. Only you can see it for now.",
      "Press “Publish to website” when you are happy with it."
    ].forEach(function (text) { steps.appendChild(make("li", "", text)); });
    container.appendChild(steps);

    renderPhoto(container);
    subhead(container, "Name and introduction");
    var grid = makeFieldGrid(container);
    textField(grid, "Your name", "name");
    textField(grid, "Your name in Nepali", "nameDevanagari", { help: "Leave empty to hide it." });
    textField(grid, "What you do", "role", { help: "The short line shown next to your name." });
    textField(grid, "Introduction", "tagline", { type: "textarea", help: "One or two sentences." });
    textField(grid, "Google Scholar link", "scholarUrl", { type: "url", help: "Opens when someone presses the Google Scholar button." });

    subhead(container, "Numbers about your work", "The row of large numbers, such as citations and h-index.");
    field(container, "Show these numbers on the website", state.visibility.metrics !== false, {
      type: "checkbox", onChange: function (value) { setPath("visibility.metrics", value); }
    }).classList.add("section-switch");
    objectList(container, "metrics", "Add a number", [
      { key: "label", label: "What it counts", help: "For example: Citations" }, { key: "value", label: "Number", help: "For example: 299 or 20+" }
    ]);
    container.appendChild(make("br"));
    textField(makeFieldGrid(container), "Small note under the numbers", "metricsNote");
  }

  function renderPhoto(container) {
    subhead(container, "Your photo");
    var box = make("div", "photo");
    var current = make("img");
    current.alt = "Your current photo";
    current.src = state.portraitUrl || "";
    var side = make("div");
    var choose = make("button", "button", "Choose a new photo");
    choose.type = "button";
    var note = make("p", "", "A square photo looks best. Use a JPG or PNG file.");
    var file = make("input");
    file.type = "file";
    file.accept = "image/*";
    file.hidden = true;
    choose.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var selected = file.files && file.files[0];
      file.value = "";
      if (!selected) return;
      var image = new Image();
      image.onerror = function () {
        note.className = "is-error";
        note.textContent = "That file could not be opened. Please choose a JPG or PNG photo.";
      };
      image.onload = function () {
        var scale = Math.min(1, 960 / image.width, 1440 / image.height);
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        var context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(image.src);
        checkpoint();
        setPath("portraitUrl", canvas.toDataURL("image/jpeg", .84));
        current.src = state.portraitUrl;
        note.className = "";
        note.textContent = "New photo added. Publish to show it on the website.";
      };
      image.src = URL.createObjectURL(selected);
    });
    side.append(choose, file, note);
    box.append(current, side);
    container.appendChild(box);
  }

  function renderAbout(container) {
    subhead(container, "Biography", "Each box is one paragraph.");
    stringList(container, "about", "Paragraph", "Add a paragraph", true);
    [["education", "Add a degree", "Degree", "Year"],
      ["training", "Add a training", "Training", "Year"],
      ["appointments", "Add a position", "Position", "Dates"]
    ].forEach(function (item) {
      subhead(container, getPath("sectionTitles." + item[0]) || item[2]);
      objectList(container, item[0], item[1], [
        { key: "title", label: item[2] }, { key: "org", label: "University or organisation" },
        { key: "year", label: item[3], help: "Leave empty to hide it." }
      ]);
    });
    var headings = makeFieldGrid(moreBox(container, "Change the headings of these lists"));
    textField(headings, "Education heading", "sectionTitles.education");
    textField(headings, "Training heading", "sectionTitles.training");
    textField(headings, "Positions heading", "sectionTitles.appointments");
  }

  function renderResearch(container) {
    subhead(container, "Research topics");
    objectList(container, "research", "Add a research topic", [
      { key: "title", label: "Topic" }, { key: "body", label: "Description", type: "textarea" }
    ]);
  }

  function renderFieldwork(container) {
    container.appendChild(make("br"));
    textField(makeFieldGrid(container), "Introduction", "fieldworkIntro", { type: "textarea" });
    subhead(container, "Languages", "Open a group to see and change its languages.");
    var list = makeRows(container, "languageGroups");
    (state.languageGroups || []).forEach(function (group, index) {
      var path = "languageGroups." + index;
      foldRow(list, "languageGroups", index, group.label, group.items.length + " languages", function (body, setTitle) {
        textField(makeFieldGrid(body), "Group name", path + ".label", {
          onChange: function (value) { setPath(path + ".label", value); setTitle(value); }
        });
        subhead(body, "Languages in this group");
        objectList(body, path + ".items", "Add a language", [
          { key: "name", label: "Language" },
          { key: "note", label: "Your work on it", type: "textarea", help: "Appears when someone points at the language with a mouse." }
        ]);
      });
    });
    addButton(container, "Add a language group", "languageGroups", { label: "", items: [] });
  }

  function renderProjects(container) {
    subhead(container, "Your projects");
    objectList(container, "projects", "Add a project", [
      { key: "title", label: "Project name" }, { key: "years", label: "Years", help: "For example: 2021-2024" },
      { key: "org", label: "Organisation or partners", type: "textarea" },
      { key: "body", label: "Description", type: "textarea" }
    ]);
  }

  function renderPublications(container) {
    var add = make("button", "button button--add", "+ Add a publication");
    add.type = "button";
    add.addEventListener("click", function () {
      checkpoint();
      setPath("publications", [{ year: new Date().getFullYear(), type: "article", title: "", authors: "D. N. Dhakal", venue: "", cites: 0, featured: false, url: "" }].concat(state.publications));
      publicationQuery = "";
      openRows.publications = 0;
      renderNav();
      renderEditor();
      $("[data-list=publications] textarea").focus();
    });
    container.appendChild(add);
    var search = make("input", "search");
    search.type = "search";
    search.placeholder = "Find a publication by title, author or year";
    search.value = publicationQuery;
    search.setAttribute("aria-label", "Find a publication");
    container.appendChild(search);
    var holder = make("div");
    container.appendChild(holder);

    function draw() {
      holder.textContent = "";
      var list = makeRows(holder, "publications");
      var found = 0;
      state.publications.forEach(function (item, index) {
        var words = (item.title + " " + item.authors + " " + item.year).toLowerCase();
        if (openRows.publications !== index && words.indexOf(publicationQuery.trim().toLowerCase()) < 0) return;
        found += 1;
        foldRow(list, "publications", index, item.title, item.year + (item.venue ? ", " + item.venue : ""), function (body, setTitle) {
          publicationForm(makeFieldGrid(body), "publications." + index + ".", setTitle);
        });
      });
      if (!found && state.publications.length) list.appendChild(make("p", "empty-state", "No publication matches your search."));
    }
    search.addEventListener("input", function () {
      publicationQuery = search.value;
      delete openRows.publications;
      draw();
    });
    draw();
  }

  function publicationForm(grid, path, setTitle) {
    textField(grid, "Title", path + "title", {
      type: "textarea", onChange: function (value) { setPath(path + "title", value); setTitle(value); }
    });
    textField(grid, "Year", path + "year", { type: "number", wide: false });
    textField(grid, "Kind", path + "type", { type: "select", wide: false, options: [
      { value: "book", label: "Book or dictionary" }, { value: "article", label: "Article or chapter" },
      { value: "report", label: "Report or survey" }, { value: "conference", label: "Conference paper" }
    ] });
    textField(grid, "Authors", path + "authors", { help: "Write your own name as “D. N. Dhakal” and it appears in bold." });
    textField(grid, "Published in", path + "venue", { type: "textarea", help: "Journal, publisher or conference. For example: Gipan 8(1), 17-28" });
    textField(grid, "Link", path + "url", { type: "url", help: "Web address of the publication. Leave empty if there is none." });
    textField(grid, "Times cited", path + "cites", { type: "number", min: 0, help: "Leave at 0 to hide it." });
    textField(grid, "Show in the short list, before “Show all publications” is pressed", path + "featured", { type: "checkbox" });
  }

  function renderTeaching(container) {
    container.appendChild(make("br"));
    textField(makeFieldGrid(container), "About your teaching", "teaching", { type: "textarea" });
    subhead(container, "Subjects you teach");
    stringList(container, "teachingAreas", "Subject", "Add a subject");
  }

  function renderContact(container) {
    container.appendChild(make("br"));
    textField(makeFieldGrid(container), "Email address", "contact.email", { type: "email" });
    subhead(container, "Postal address", "Each box is one line of the address.");
    stringList(container, "contact.address", "Address line", "Add an address line");
    subhead(container, "Links to your profiles");
    objectList(container, "contact.links", "Add a link", [
      { key: "label", label: "Name of the link", help: "For example: ResearchGate" },
      { key: "url", label: "Web address", type: "url" }
    ]);
  }

  function moreBox(container, title) {
    var box = make("details", "more");
    var inside = make("div");
    box.append(make("summary", "", title), inside);
    container.appendChild(box);
    return inside;
  }

  function textFields(parent, items) {
    var grid = makeFieldGrid(parent);
    items.forEach(function (item) { textField(grid, item[0], item[1], { type: item[2], wide: item[2] === "textarea" }); });
  }

  function renderSettings(container) {
    subhead(container, "Colours", "Click a colour to change it. These are used when the website is in light mode.");
    textFields(container, [
      ["Buttons and links", "appearance.accent", "color"], ["Buttons when pointed at", "appearance.accentHover", "color"],
      ["Page background", "appearance.paper", "color"], ["Shaded background", "appearance.surface", "color"],
      ["Headings", "appearance.ink", "color"], ["Text", "appearance.inkMuted", "color"],
      ["Small text", "appearance.inkSubtle", "color"], ["Lines", "appearance.border", "color"]
    ]);

    subhead(container, "Footer");
    textField(makeFieldGrid(container), "Text at the very bottom", "footerNote", { type: "textarea" });

    subhead(container, "Menu at the top");
    objectList(container, "navigation", "Add a menu item", [
      { key: "label", label: "Menu text" },
      { key: "id", label: "Goes to", type: "select", options: SECTIONS.filter(function (section) { return section.page; })
        .map(function (section) { return { value: section.page, label: section.label }; }) }
    ]);

    subhead(container, "Google search", "What people see in Google results and on the browser tab.");
    textField(makeFieldGrid(container), "Title", "pageTitle");
    container.appendChild(make("br"));
    textField(makeFieldGrid(container), "Description", "pageDescription", { type: "textarea" });

    textFields(moreBox(container, "Change button texts and small labels"), [
      ["Publications button", "copy.viewPublications"], ["Google Scholar button", "copy.heroScholar"],
      ["Link to all publications", "copy.fullScholar"], ["Small label above publications", "copy.publicationsEyebrow"],
      ["“Show all” button", "copy.showAll"], ["“Show selected” button", "copy.showSelected"],
      ["Filter: all", "copy.filterAll"], ["Filter: books", "copy.filterBooks"],
      ["Filter: articles", "copy.filterArticles"], ["Filter: reports", "copy.filterReports"],
      ["Filter: conference papers", "copy.filterConference"], ["When nothing matches", "copy.noPublications"],
      ["Subjects heading", "copy.areasTaught"], ["Address heading", "copy.address"],
      ["Email heading", "copy.email"], ["Profiles heading", "copy.profiles"]
    ]);

    var backup = moreBox(container, "Save or load a copy");
    backup.appendChild(make("p", "editor-help", "Save everything in a file on this computer. Loading the file later brings it all back, and nothing changes on the website until you publish."));
    var buttons = make("div", "row__buttons");
    var save = make("button", "button", "Save a copy");
    var load = make("button", "button", "Load a copy");
    var file = make("input");
    save.type = load.type = "button";
    file.type = "file";
    file.accept = "application/json,.json";
    file.hidden = true;
    save.addEventListener("click", exportBackup);
    load.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () { if (file.files[0]) importBackup(file.files[0]); file.value = ""; });
    buttons.append(save, load, file);
    backup.appendChild(buttons);
  }

  var RENDER = {
    home: renderHome, about: renderAbout, research: renderResearch, fieldwork: renderFieldwork, projects: renderProjects,
    publications: renderPublications, teaching: renderTeaching, contact: renderContact, settings: renderSettings
  };

  function renderEditor() {
    var container = $("#editorContent");
    var pane = $("#editorPane");
    var scroll = pane.scrollTop;
    container.style.minHeight = container.offsetHeight + "px"; // keeps the page from jumping
    container.textContent = "";
    heading(container);
    RENDER[activeSection](container);
    container.style.minHeight = "";
    pane.scrollTop = scroll;
  }

  function renderNav() {
    var nav = $("#sectionNav");
    nav.innerHTML = "";
    SECTIONS.forEach(function (section) {
      var button = make("button", "section-nav__item" + (section.id === activeSection ? " is-active" : ""));
      button.type = "button";
      if (section.id === activeSection) button.setAttribute("aria-current", "page");
      button.appendChild(make("span", "", section.label));
      if (section.page && state.visibility[section.page] === false) button.appendChild(make("span", "section-nav__tag", "Hidden"));
      button.addEventListener("click", function () { openSection(section.id, true); });
      nav.appendChild(button);
    });
  }

  function download(filename, content, type) {
    var url = URL.createObjectURL(new Blob([content], { type: type }));
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportBackup() {
    download("website-copy.json", JSON.stringify(state, null, 2), "application/json;charset=utf-8");
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var imported = JSON.parse(reader.result);
        if (!imported || typeof imported.name !== "string" || !Array.isArray(imported.publications)) throw new Error("Invalid backup");
        checkpoint();
        state = Object.assign(clone(original), imported);
        saveDraft();
        renderAll();
      } catch (error) {
        window.alert("That file could not be read. Choose a file you saved here with “Save a copy”.");
      }
    };
    reader.readAsText(file);
  }

  function bindToolbar() {
    $("#publishButton").addEventListener("click", publish);
    $("#discardButton").addEventListener("click", function () {
      if (!window.confirm("Cancel every change you have not published? The website itself stays as it is.")) return;
      checkpoint();
      state = clone(original);
      saveDraft();
      renderAll();
    });
    $("#signOutButton").addEventListener("click", function () {
      api("DELETE", "api/session").then(function () { window.location.reload(); }, showError);
    });
    $("#undoButton").addEventListener("click", undo);
    $("#toastUndo").addEventListener("click", undo);
    function undo() {
      $("#toast").hidden = true;
      if (!undoStack.length) return;
      state = undoStack.pop();
      saveDraft();
      renderAll();
    }
    Array.prototype.forEach.call(document.querySelectorAll(".preview-mode"), function (button) {
      button.addEventListener("click", function () {
        document.querySelectorAll(".preview-mode").forEach(function (item) {
          var active = item === button;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", String(active));
        });
        $("#previewStage").classList.toggle("is-mobile", button.dataset.preview === "mobile");
      });
    });
  }

  function renderAll() {
    renderNav();
    renderEditor();
    queuePreview();
  }

  /* ------------------------------------------------- Sign in and publish */
  function api(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined
    }).catch(function () {
      throw new Error("No connection. Check your internet and try again.");
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (result) {
        if (response.ok) return result;
        var error = new Error(result.error || (response.status === 413
          ? "The photo is too large to publish. Choose a smaller one."
          : "The editor service is not available on this address."));
        error.status = response.status;
        throw error;
      });
    });
  }

  function showLogin(message, askPassword) {
    $("#login").hidden = false;
    $("#loginMessage").textContent = message;
    $("#loginFields").hidden = !askPassword;
    $("#retryButton").hidden = askPassword;
    if (askPassword) $("#loginPassword").focus();
  }

  function showError(error) {
    if (error.status === 401) showLogin("Please sign in again. Your changes are still here.", true);
    setStatus(error.message, true);
  }

  // Loads the published content, then puts any unpublished draft back on top.
  function load() {
    return api("GET", "api/content").then(function (result) {
      var draft = started ? state : loadDraft();
      var draftVersion = started ? version : localStorage.getItem(VERSION_KEY);
      original = result.data;
      version = result.version;
      state = clone(original);
      if (draft) {
        draft = Object.assign(clone(original), draft);
        var differs = JSON.stringify(draft) !== JSON.stringify(original);
        if (differs && (draftVersion === version || window.confirm(
          "This browser has unpublished changes, but the website has been updated since they were made.\n\n" +
          "OK: keep editing these changes (publishing them replaces the newer update).\n" +
          "Cancel: throw them away and start from the current website."))) state = draft;
      }
      if (!started) {
        started = true;
        bindToolbar();
      }
      $("#login").hidden = true;
      $("#adminLayout").hidden = false;
      saveDraft();
      renderAll();
    });
  }

  function start() {
    load().catch(function (error) {
      if (error.status === 401) showLogin("Enter your password to make changes.", true);
      else showLogin(error.message, false);
    });
  }

  function publish() {
    var layout = $("#adminLayout");
    window.clearTimeout(liveCheck);
    layout.inert = true;
    $(".topbar__actions").inert = true;
    setStatus("Publishing…");
    api("PUT", "api/content", { version: version, data: state }).then(function (result) {
      original = result.data;
      version = result.version;
      state = clone(original);
      undoStack = [];
      saveDraft();
      renderEditor();
      setStatus("Saved. Updating the website…");
      waitUntilLive(JSON.stringify(original), Date.now() + 2 * 60 * 1000);
    }).catch(function (error) {
      if (error.status === 409) return load();
      showError(error);
    }).catch(showError).then(function () {
      layout.inert = false;
      $(".topbar__actions").inert = false;
    });
  }

  // Caches need a moment to refresh; report success only once visitors can see it.
  function waitUntilLive(expected, deadline) {
    liveCheck = window.setTimeout(function () {
      fetch("api/site", { cache: "no-store" })
        .then(function (response) { return response.text(); })
        .then(function (source) {
          return source.indexOf(expected) >= 0;
        })
        .catch(function () { return false; })
        .then(function (isLive) {
          if (JSON.stringify(original) !== expected) return;
          if (isLive) {
            if (!isChanged()) setStatus("Done. Your changes are on the website");
            queuePreview();
          } else if (Date.now() < deadline) waitUntilLive(expected, deadline);
          else if (!isChanged()) setStatus("Saved, but the website has not updated yet. Check it again later.", true);
        });
    }, 1000);
  }

  function boot() {
    $("#showPassword").addEventListener("change", function (event) {
      $("#loginPassword").type = event.target.checked ? "text" : "password";
    });
    $("#retryButton").addEventListener("click", start);
    $("#loginForm").addEventListener("submit", function (event) {
      event.preventDefault();
      var button = $("#loginButton");
      button.disabled = true;
      api("POST", "api/session", { password: $("#loginPassword").value }).then(function () {
        $("#loginPassword").value = "";
        return load();
      }).catch(function (error) {
        showLogin(error.message, true);
      }).then(function () { button.disabled = false; });
    });
    window.addEventListener("beforeunload", function (event) {
      if (started && isChanged()) event.preventDefault();
    });
    start();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
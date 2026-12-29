(function () {
  "use strict";

  const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const prefersReducedMotion = () => reduceMotionQuery.matches;

  const nav = document.getElementById("nav");
  const sections = Array.from(document.querySelectorAll("section[id]"));
  const navLinks = Array.from(document.querySelectorAll(".nav-links a"));
  const ham = document.getElementById("hamburger");
  const mob = document.getElementById("mob-menu");
  const toast = document.getElementById("toast");
  const toastMsg = document.getElementById("toast-msg");
  const form = document.getElementById("contact-form");
  const formBody = document.getElementById("form-body");
  const formOk = document.getElementById("form-ok");
  const subBtn = document.getElementById("sub-btn");
  const resetBtn = document.getElementById("reset-btn");
  const revealItems = document.querySelectorAll(".rv");
  const mobLinks = mob ? Array.from(mob.querySelectorAll("a")) : [];

  let toastTimer;
  let formStatus = document.getElementById("form-status");
  let lastFocusedElement = null;

  window.addEventListener("error", function (event) {
    console.error("A&T Runtime Error:", event.error);
    showToast("Script error. Please refresh and try again.");
  });

  document.querySelectorAll("[data-email]").forEach(function (el) {
    const fullEmail = "info@aandtgroup.co.za";
    el.textContent = fullEmail;
    const anchor = el.closest("a");
    if (anchor) {
      anchor.href = "mailto:" + fullEmail;
    }
  });

  function closeMenu() {
    if (ham) {
      ham.classList.remove("open");
      ham.setAttribute("aria-expanded", "false");
    }
    if (mob) {
      mob.classList.remove("open");
      mob.setAttribute("aria-hidden", "true");
    }
    document.body.style.overflow = "";
  }

  function openMenu() {
    if (!ham || !mob) {
      return;
    }

    lastFocusedElement = document.activeElement;
    ham.classList.add("open");
    ham.setAttribute("aria-expanded", "true");
    mob.classList.add("open");
    mob.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    if (mobLinks[0]) {
      mobLinks[0].focus();
    }
  }

  if (ham) {
    ham.addEventListener("click", function () {
      const open = !ham.classList.contains("open");
      if (open) {
        openMenu();
      } else {
        closeMenu();
        ham.focus();
      }
    });
  }

  document.addEventListener("click", function (e) {
    if (ham && mob && !ham.contains(e.target) && !mob.contains(e.target)) {
      closeMenu();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && ham && ham.classList.contains("open")) {
      closeMenu();
      if (lastFocusedElement instanceof HTMLElement) {
        lastFocusedElement.focus();
      } else {
        ham.focus();
      }
    }
  });

  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener("click", function (e) {
      const id = this.getAttribute("href");
      if (id === "#") {
        e.preventDefault();
        return;
      }

      const target = document.querySelector(id);
      if (!target) {
        return;
      }

      e.preventDefault();
      closeMenu();
      target.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start"
      });
    });
  });

  function updateNavState() {
    if (nav) {
      nav.classList.toggle("scrolled", window.scrollY > 50);
    }

    let currentSection = "";
    sections.forEach(function (section) {
      if (window.scrollY >= section.offsetTop - 140) {
        currentSection = section.id;
      }
    });

    navLinks.forEach(function (link) {
      link.classList.toggle("active", link.getAttribute("href") === "#" + currentSection);
    });
  }

  window.addEventListener("scroll", updateNavState, { passive: true });
  updateNavState();

  if (prefersReducedMotion()) {
    revealItems.forEach(function (item) {
      item.classList.add("in");
    });
  } else if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -50px 0px" });

    revealItems.forEach(function (item) {
      observer.observe(item);
    });
  } else {
    revealItems.forEach(function (item) {
      item.classList.add("in");
    });
  }

  function showToast(message) {
    if (!toast || !toastMsg) {
      return;
    }

    toastMsg.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove("show");
    }, 4500);
  }

  if (form && !formStatus) {
    formStatus = document.createElement("div");
    formStatus.id = "form-status";
    formStatus.className = "form-status";
    formStatus.setAttribute("aria-live", "polite");
    if (subBtn && subBtn.parentNode === form) {
      form.insertBefore(formStatus, subBtn);
    } else {
      form.appendChild(formStatus);
    }
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function setErr(fieldId, errId, show) {
    const field = document.getElementById(fieldId);
    if (field) {
      field.classList.toggle("err", show);
    }

    const msg = document.getElementById(errId);
    if (msg) {
      msg.style.display = show ? "block" : "none";
    }
  }

  function setStatus(message, isError) {
    if (!formStatus) {
      return;
    }

    formStatus.textContent = message || "";
    formStatus.classList.toggle("is-error", !!isError);
    formStatus.classList.toggle("is-success", !!message && !isError);
  }

  if (form) {
    form.addEventListener("submit", function (e) {
      const canUseAjax =
        window.location.protocol !== "file:" &&
        /^https?:$/.test(window.location.protocol) &&
        typeof window.fetch === "function";

      if (!canUseAjax) {
        return;
      }

      e.preventDefault();

      const nameEl = document.getElementById("fn");
      const emailEl = document.getElementById("fe");
      const msgEl = document.getElementById("fm");
      if (!nameEl || !emailEl || !msgEl) {
        setStatus("Form inputs are missing. Please refresh and try again.", true);
        return;
      }

      const name = nameEl.value.trim();
      const email = emailEl.value.trim();
      const msg = msgEl.value.trim();

      let valid = true;
      setStatus("", false);
      setErr("fn", "fn-err", !name);
      if (!name) valid = false;
      setErr("fe", "fe-err", !validEmail(email));
      if (!validEmail(email)) valid = false;
      setErr("fm", "fm-err", !msg);
      if (!msg) valid = false;

      if (!valid) {
        setStatus("Please correct the highlighted fields.", true);
        return;
      }

      if (!subBtn) {
        return;
      }

      subBtn.disabled = true;
      const originalBtnHtml = subBtn.innerHTML;
      subBtn.innerHTML = '<svg width="15" height="15" class="spin-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg> Sending...';
      setStatus("Sending your message...", false);

      const formData = new FormData(form);
      const controller = new AbortController();
      const timeoutId = setTimeout(function () {
        controller.abort();
      }, 15000);

      fetch(form.action, {
        method: "POST",
        body: formData,
        signal: controller.signal,
        headers: { Accept: "application/json" }
      }).then(function (response) {
        clearTimeout(timeoutId);

        if (response.ok) {
          if (formBody) {
            formBody.style.display = "none";
          }
          if (formOk) {
            formOk.style.display = "block";
          }
          setStatus("", false);
          showToast("Message sent successfully.");
          form.reset();
          return null;
        }

        return response.json().then(function (data) {
          const errorMsg = data && data.errors
            ? data.errors.map(function (err) { return err.message; }).join(", ")
            : "Submission failed";
          setStatus(errorMsg, true);
          showToast(errorMsg);
          return null;
        }).catch(function () {
          const fallbackMsg = "Error: " + response.status;
          setStatus(fallbackMsg, true);
          showToast(fallbackMsg);
          return null;
        });
      }).catch(function (error) {
        clearTimeout(timeoutId);
        console.error("A&T Form: Network error", error);
        setStatus("Connection issue detected. Submitting directly...", true);
        showToast(error.name === "AbortError"
          ? "Request timed out, retrying via direct submit..."
          : "Network error, retrying via direct submit...");
        HTMLFormElement.prototype.submit.call(form);
      }).finally(function () {
        subBtn.disabled = false;
        subBtn.innerHTML = originalBtnHtml;
      });
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", function (e) {
      e.preventDefault();
      if (formBody) {
        formBody.style.display = "block";
      }
      if (formOk) {
        formOk.style.display = "none";
      }
      setStatus("", false);
      if (form) {
        form.reset();
      }
    });
  }
})();


(function () {
  "use strict";

  const assessment = document.getElementById("readiness-assessment");
  if (!assessment) {
    return;
  }

  const checkboxes = Array.from(assessment.querySelectorAll('input[type="checkbox"]'));
  const groups = Array.from(assessment.querySelectorAll(".checklist-group"));
  const scoreValue = document.getElementById("score-value");
  const scoreProgress = document.getElementById("score-progress");
  const scoreLabel = document.getElementById("score-label");
  const scoreSummary = document.getElementById("score-summary");
  const scoreCount = document.getElementById("score-count");
  const priorityWrap = document.getElementById("priority-wrap");
  const priorityList = document.getElementById("priority-list");
  const reset = document.getElementById("score-reset");
  const printButton = document.getElementById("assessment-print");
  const resultForm = document.getElementById("assessment-form");
  const resultFormBody = document.getElementById("assessment-form-body");
  const resultFormSuccess = document.getElementById("assessment-form-success");
  const resultSubmit = document.getElementById("assessment-submit");
  const resultStatus = document.getElementById("assessment-form-status");
  const resultField = document.getElementById("assessment-result-field");
  const priorityField = document.getElementById("assessment-priority-field");
  const areaFields = [
    document.getElementById("assessment-monthly-field"),
    document.getElementById("assessment-tax-field"),
    document.getElementById("assessment-reporting-field"),
    document.getElementById("assessment-systems-field")
  ];
  const lfAreas = Array.from(document.querySelectorAll(".lf-area"));
  const lfIntro = document.getElementById("lf-next-intro");
  const lfIntroDefault = lfIntro ? lfIntro.textContent : "";

  // A low score needs people before software, so A&T's packages come first.
  const lfSection = document.getElementById("ledgrflow-next");
  const atSection = document.getElementById("at-packages");
  const lfAction = document.getElementById("next-ledgrflow");
  const atAction = document.getElementById("next-at");
  const noneButton = document.getElementById("assessment-none");

  function putRightHelpFirst(atFirst) {
    if (!lfSection || !atSection || !lfAction || !atAction) {
      return;
    }
    const first = atFirst ? atSection : lfSection;
    const second = atFirst ? lfSection : atSection;
    if (first.nextElementSibling !== second) {
      second.parentNode.insertBefore(first, second);
    }
    atSection.querySelector(".tag").textContent = atFirst ? "Your next step" : "Rather have A&T do it?";
    lfSection.querySelector(".tag").textContent = atFirst ? "Rather do it yourself?" : "Your next step";
    const lead = atFirst ? atAction : lfAction;
    const follow = atFirst ? lfAction : atAction;
    lead.className = "score-primary-action";
    follow.className = "score-secondary-action";
    if (lead.nextElementSibling !== follow) {
      follow.parentNode.insertBefore(lead, follow);
    }
  }

  function joinAreas(list) {
    const lower = list.map(function (area) { return area.toLowerCase(); });
    if (lower.length === 1) {
      return lower[0];
    }
    return lower.slice(0, -1).join(", ") + " and " + lower[lower.length - 1];
  }

  const shortLabels = [
    "Transactions recorded monthly",
    "Bank and credit accounts reconciled",
    "Personal and business expenses separated",
    "Receivables and payables reviewed",
    "VAT treatment correct",
    "SARS submissions fully supported",
    "Payroll agrees to payments and submissions",
    "Filing dates tracked in advance",
    "Current management reports available",
    "Cash flow reviewed before commitments",
    "Actuals compared with budget or forecast",
    "Profit and cash drivers understood",
    "Supporting documents easy to retrieve",
    "Financial system access controlled",
    "Accounting responsibilities assigned",
    "Data export and backup available"
  ];

  // "None of these yet" was pressed: a score of 0 is then a result, not a blank form.
  let noneYet = false;

  function getResult(score, checked) {
    if (checked === 0 && !noneYet) {
      return {
        label: "Start the assessment",
        summary: "Select every statement that is consistently true in your business."
      };
    }
    if (score < 40) {
      return {
        label: "Immediate attention needed",
        summary: "Important accounting foundations are missing. Start with the priority areas below before the gaps create more risk."
      };
    }
    if (score < 70) {
      return {
        label: "Foundation in progress",
        summary: "Some good practices are in place, but inconsistency may still affect reporting, compliance, and decisions."
      };
    }
    if (score < 88) {
      return {
        label: "Mostly ready",
        summary: "Your accounting foundation is working. Closing the remaining gaps will make it more dependable and decision-ready."
      };
    }
    return {
      label: "Ready to support growth",
      summary: "Your core practices are in good shape. Keep them consistent and review them as the business becomes more complex."
    };
  }

  function buildAreaSummary(group) {
    const boxes = Array.from(group.querySelectorAll('input[type="checkbox"]'));
    const confirmed = [];
    const gaps = [];

    boxes.forEach(function (box) {
      const label = shortLabels[checkboxes.indexOf(box)];
      if (box.checked) {
        confirmed.push(label);
      } else {
        gaps.push(label);
      }
    });

    return "Confirmed (" + confirmed.length + "/4): " + (confirmed.join("; ") || "None") +
      "\nGaps (" + gaps.length + "/4): " + (gaps.join("; ") || "None");
  }

  function updateAssessment() {
    const checked = checkboxes.filter(function (box) { return box.checked; }).length;
    if (checked > 0) {
      noneYet = false;
    }
    const started = checked > 0 || noneYet;
    if (noneButton) {
      noneButton.setAttribute("aria-pressed", String(noneYet));
    }
    const score = Math.round((checked / checkboxes.length) * 100);
    const result = getResult(score, checked);
    const priorities = groups.filter(function (group) {
      return group.querySelectorAll('input[type="checkbox"]:checked').length < 3;
    }).map(function (group) {
      return group.getAttribute("data-area");
    });

    scoreValue.textContent = String(score);
    scoreProgress.style.width = score + "%";
    scoreLabel.textContent = result.label;
    scoreSummary.textContent = result.summary;
    scoreCount.textContent = String(checked);

    priorityList.innerHTML = "";
    priorities.forEach(function (area) {
      const item = document.createElement("li");
      item.textContent = area;
      priorityList.appendChild(item);
    });
    priorityWrap.hidden = !started || priorities.length === 0;
    putRightHelpFirst(started && score < 40);

    lfAreas.forEach(function (card) {
      card.classList.toggle("is-priority", started && priorities.indexOf(card.getAttribute("data-area")) !== -1);
    });
    if (lfIntro) {
      if (!started) {
        lfIntro.textContent = lfIntroDefault;
      } else if (priorities.length === 0) {
        lfIntro.textContent = "Your foundation is in good shape. LedgrFlow keeps it that way, with your books, VAT and reports in one place.";
      } else {
        lfIntro.textContent = "Your result points to " + joinAreas(priorities) +
          ". LedgrFlow, the accounting software A&T built for South African businesses, covers " +
          (priorities.length === 1 ? "it" : "each of them") + ".";
      }
    }

    if (resultField) {
      const level = !started ? "Not started" : result.label;
      resultField.value = score + "/100 | " + level + " | " + checked + " of " +
        checkboxes.length + " practices confirmed";
      priorityField.value = priorities.length ? priorities.join(", ") : "None";
      groups.forEach(function (group, index) {
        areaFields[index].value = buildAreaSummary(group);
      });
    }
  }

  checkboxes.forEach(function (box) {
    box.addEventListener("change", updateAssessment);
  });

  if (noneButton) {
    noneButton.addEventListener("click", function () {
      checkboxes.forEach(function (box) {
        box.checked = false;
      });
      noneYet = true;
      updateAssessment();
      scoreLabel.scrollIntoView({ block: "center" });
    });
  }

  if (reset) {
    reset.addEventListener("click", function () {
      noneYet = false;
      checkboxes.forEach(function (box) {
        box.checked = false;
      });
      updateAssessment();
      checkboxes[0].focus();
    });
  }

  if (printButton) {
    printButton.addEventListener("click", function () {
      window.print();
    });
  }

  if (resultForm) {
    resultForm.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!resultForm.checkValidity()) {
        resultForm.reportValidity();
        return;
      }

      const originalText = resultSubmit.textContent;
      resultSubmit.disabled = true;
      resultSubmit.textContent = "Sending assessment...";
      resultStatus.textContent = "Sending your result securely to A&T.";

      fetch(resultForm.action, {
        method: "POST",
        body: new FormData(resultForm),
        headers: { Accept: "application/json" }
      }).then(function (response) {
        if (!response.ok) {
          throw new Error("Submission failed");
        }
        resultFormBody.hidden = true;
        resultFormSuccess.hidden = false;
        resultStatus.textContent = "";
        resultForm.reset();
      }).catch(function () {
        resultStatus.textContent = "We could not send the assessment. Please try again or contact A&T directly.";
      }).finally(function () {
        resultSubmit.disabled = false;
        resultSubmit.textContent = originalText;
      });
    });
  }

  updateAssessment();
})();


(function () {
  "use strict";

  const forms = Array.from(document.querySelectorAll(".newsletter-form"));

  forms.forEach(function (form) {
    const status = form.querySelector(".newsletter-status");
    const button = form.querySelector('button[type="submit"]');
    const emailInput = form.querySelector('input[name="email"]');
    const consentInput = form.querySelector('input[name="consent"]');
    const consentLabel = consentInput.closest(".newsletter-consent");

    // Show our own inline messages instead of the browser's validation pop-ups.
    // Without JavaScript the browser's validation still applies.
    form.noValidate = true;

    function setStatus(message, isError) {
      status.textContent = message || "";
      status.classList.toggle("is-error", !!isError);
      status.classList.toggle("is-success", !!message && !isError);
    }

    function clearErrors() {
      emailInput.classList.remove("err");
      emailInput.removeAttribute("aria-invalid");
      consentLabel.classList.remove("err");
      consentInput.removeAttribute("aria-invalid");
    }

    function validate() {
      clearErrors();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim())) {
        emailInput.classList.add("err");
        emailInput.setAttribute("aria-invalid", "true");
        setStatus("Please enter a valid email address.", true);
        emailInput.focus();
        return false;
      }
      if (!consentInput.checked) {
        consentLabel.classList.add("err");
        consentInput.setAttribute("aria-invalid", "true");
        setStatus("Please tick the box to agree to receive the newsletter.", true);
        consentInput.focus();
        return false;
      }
      return true;
    }

    [emailInput, consentInput].forEach(function (input) {
      input.addEventListener(input === consentInput ? "change" : "input", function () {
        if (status.classList.contains("is-error")) {
          clearErrors();
          setStatus("", false);
        }
      });
    });

    form.addEventListener("submit", function (event) {
      if (typeof window.fetch !== "function" || !/^https?:$/.test(window.location.protocol)) {
        return;
      }

      event.preventDefault();
      if (!validate()) {
        return;
      }

      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = "Sending...";
      setStatus("", false);

      fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        headers: { Accept: "application/json" }
      }).then(function (response) {
        return response.json().catch(function () {
          return { ok: false };
        }).then(function (data) {
          if (response.ok && data.ok) {
            setStatus(data.message, false);
            form.reset();
            return;
          }
          setStatus(data.message || "We could not sign you up. Please try again later.", true);
        });
      }).catch(function () {
        setStatus("Connection problem. Please check your internet connection and try again.", true);
      }).finally(function () {
        button.disabled = false;
        button.textContent = originalText;
      });
    });
  });

  const page = document.getElementById("newsletter-page");
  if (!page) {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  let state = params.get("status") || "default";
  const token = params.get("token");

  if (state === "confirm") {
    if (token) {
      document.getElementById("newsletter-token").value = token;
    } else {
      state = "invalid";
    }
  }

  if (state === "unsubscribe") {
    // A "+" in an address arrives as a space when the link is not URL-encoded.
    const email = (params.get("email") || "").trim().replace(/ /g, "+");
    document.getElementById("newsletter-unsubscribe-email").value = email;
  }

  const panels = Array.from(page.querySelectorAll("[data-newsletter-state]"));
  const match = panels.some(function (panel) {
    return panel.getAttribute("data-newsletter-state") === state;
  });
  panels.forEach(function (panel) {
    const name = panel.getAttribute("data-newsletter-state");
    panel.hidden = match ? name !== state : name !== "default";
  });
})();

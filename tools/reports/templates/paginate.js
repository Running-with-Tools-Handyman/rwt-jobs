/* Lays the report out on fixed-size pages.
   1. Each .flow holds .block children; they are moved into as many pages as they need.
      A block with .keep-next travels with the block after it.
   2. On photo pages, the photo frame shrinks until every word under it fits.
   3. Pages are numbered, any page that still overflows is listed in html[data-overflow],
      then html[data-ready="1"] tells the printer it is safe to print. */
(function () {
  "use strict";

  function overflows(body) {
    return body.scrollHeight > body.clientHeight + 0.5;
  }

  function newFlowPage(after) {
    var template = document.getElementById("tpl-flowpage");
    var page = template.content.firstElementChild.cloneNode(true);
    after.parentNode.insertBefore(page, after.nextSibling);
    return page;
  }

  function paginateFlow(flow) {
    var blocks = Array.prototype.slice.call(flow.children);
    var page = newFlowPage(flow);
    var body = page.querySelector(".page-body");
    blocks.forEach(function (block) {
      body.appendChild(block);
      if (!overflows(body) || body.children.length === 1) {
        return;
      }
      var moving = [block];
      var previous = block.previousElementSibling;
      while (previous && previous.classList.contains("keep-next")) {
        moving.unshift(previous);
        previous = previous.previousElementSibling;
      }
      if (moving.length === body.children.length) {
        moving = [block];
      }
      page = newFlowPage(page);
      body = page.querySelector(".page-body");
      moving.forEach(function (node) { body.appendChild(node); });
    });
    flow.parentNode.removeChild(flow);
  }

  var MIN_FRAME = 150;

  function frameHeight(page) {
    return parseFloat(page.style.getPropertyValue("--frame-h"));
  }

  function setFrameHeight(page, height) {
    page.style.setProperty("--frame-h", String(height));
  }

  function shrinkFrame(page, body) {
    var height = frameHeight(page);
    while (overflows(body) && height > MIN_FRAME) {
      height = Math.max(MIN_FRAME, height - 6);
      setFrameHeight(page, height);
    }
  }

  function growFrame(page, body, limit) {
    var height = frameHeight(page);
    while (!overflows(body) && height < limit) {
      height = Math.min(limit, height + 6);
      setFrameHeight(page, height);
    }
    while (overflows(body) && height > MIN_FRAME) {
      height = Math.max(MIN_FRAME, height - 6);
      setFrameHeight(page, height);
    }
  }

  /* Second layout for a photo with a lot of text: every field full width under the photo. */
  function stackFields(page, body) {
    var file = body.querySelector(".ph-file");
    Array.prototype.forEach.call(body.querySelectorAll(".ph-pair > .fld, .ph-side > .fld"), function (field) {
      body.insertBefore(field, file);
    });
    Array.prototype.forEach.call(body.querySelectorAll(".ph-pair, .ph-side"), function (holder) {
      holder.parentNode.removeChild(holder);
    });
    page.classList.add("stacked");
  }

  /* Last resort: fields that still do not fit move to continuation pages, last field first.
     The description stays with the photo when it can; a long one moves too. */
  function continuationPage(after, page) {
    var next = page.cloneNode(false);
    next.removeAttribute("id");
    next.classList.remove("photo");
    next.classList.add("photo-cont");
    var nextBody = document.createElement("div");
    nextBody.className = "page-body";
    var head = page.querySelector(".ph-head").cloneNode(true);
    head.querySelector("h3").textContent += ", continued";
    nextBody.appendChild(head);
    next.appendChild(page.querySelector(".run").cloneNode(true));
    next.appendChild(nextBody);
    next.appendChild(page.querySelector(".foot").cloneNode(true));
    after.parentNode.insertBefore(next, after.nextSibling);
    return next;
  }

  function continuePhoto(page, body) {
    var fields = Array.prototype.filter.call(body.children, function (el) {
      return el.classList.contains("fld");
    });
    var moved = [];
    while (overflows(body) && fields.length) {
      var field = fields.pop();
      body.removeChild(field);
      moved.unshift(field);
    }
    var last = page;
    var lastBody = null;
    function nextPage() {
      last = continuationPage(last, page);
      lastBody = last.querySelector(".page-body");
    }
    moved.forEach(function (field) {
      if (!lastBody) {
        nextPage();
      }
      lastBody.appendChild(field);
      if (overflows(lastBody) && lastBody.children.length > 2) {
        lastBody.removeChild(field);
        nextPage();
        lastBody.appendChild(field);
      }
      var rest = overflows(lastBody) ? splitList(field, lastBody) : null;
      while (rest) {
        nextPage();
        lastBody.appendChild(rest);
        rest = overflows(lastBody) ? splitList(rest, lastBody) : null;
      }
    });
  }

  /* A list too long for one page is cut between two of its items. Returns the field holding the rest. */
  function splitList(field, body) {
    var list = field.querySelector("ul");
    if (!list || list.children.length < 2) {
      return null;
    }
    var rest = field.cloneNode(true);
    var restList = rest.querySelector("ul");
    while (restList.firstChild) {
      restList.removeChild(restList.firstChild);
    }
    var label = rest.querySelector(".fld-l");
    if (label) {
      label.textContent += ", continued";
    }
    while (overflows(body) && list.children.length > 1) {
      restList.insertBefore(list.lastElementChild, restList.firstChild);
    }
    return restList.children.length ? rest : null;
  }

  function fitPhotos() {
    Array.prototype.forEach.call(document.querySelectorAll(".page.photo"), function (page) {
      var body = page.querySelector(".page-body");
      var natural = frameHeight(page);
      shrinkFrame(page, body);
      if (!overflows(body)) {
        return;
      }
      stackFields(page, body);
      setFrameHeight(page, natural);
      shrinkFrame(page, body);
      if (!overflows(body)) {
        return;
      }
      continuePhoto(page, body);
      growFrame(page, body, natural);
    });
  }

  function numberPages() {
    var pages = document.querySelectorAll(".page");
    Array.prototype.forEach.call(pages, function (page, index) {
      Array.prototype.forEach.call(page.querySelectorAll(".pg-n"), function (el) {
        el.textContent = String(index + 1);
      });
      Array.prototype.forEach.call(page.querySelectorAll(".pg-total"), function (el) {
        el.textContent = String(pages.length);
      });
    });
  }

  /* Which pages still hold more than fits, so the builder can stop instead of printing clipped text.
     "cover", "summary", or "photo-07". */
  function overflowing() {
    var found = [];
    Array.prototype.forEach.call(document.querySelectorAll(".page-body, .fit, .page.cover"), function (el) {
      if (el.scrollHeight - el.clientHeight <= 1 && el.scrollWidth - el.clientWidth <= 1) {
        return;
      }
      var page = el.closest(".page");
      var number = page.querySelector(".ph-num");
      found.push(page.classList.contains("cover") ? "cover" : number ? "photo-" + number.textContent : "summary");
    });
    return found;
  }

  function imagesReady() {
    return Promise.all(Array.prototype.map.call(document.images, function (img) {
      if (img.complete) {
        return Promise.resolve();
      }
      return new Promise(function (resolve) {
        img.addEventListener("load", resolve);
        img.addEventListener("error", resolve);
      });
    }));
  }

  window.addEventListener("load", function () {
    Promise.all([document.fonts.ready, imagesReady()]).then(function () {
      Array.prototype.forEach.call(document.querySelectorAll(".flow"), paginateFlow);
      fitPhotos();
      numberPages();
      document.documentElement.dataset.overflow = JSON.stringify(overflowing());
      document.documentElement.dataset.ready = "1";
    });
  });
})();

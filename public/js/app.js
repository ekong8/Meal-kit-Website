// 화면을 편하게 만드는 코드입니다. 이 파일이 없어도 가입, 장바구니, 주문은 모두 동작합니다.
;(() => {
  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]

  // ---------- 사진을 못 불러왔을 때 깨진 아이콘 대신 바탕색만 표시 ----------
  $$("img").forEach((img) => {
    const hide = () => img.classList.add("is-broken")
    if (img.complete && !img.naturalWidth && img.loading !== "lazy") hide()
    img.addEventListener("error", hide)
  })

  // ---------- 알림 ----------
  const toast = $("[data-toast]")
  let toastTimer
  function showToast(message, withCartLink) {
    $("[data-toast-text]", toast).textContent = message
    $("a", toast).hidden = !withCartLink
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.hidden = true), 4000)
  }

  // ---------- 장바구니 담기: 페이지를 옮기지 않고 처리 ----------
  $$("form[data-add]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault()
      const button = $("button[type=submit]", form)
      button.disabled = true
      try {
        const response = await fetch(form.action, {
          method: "POST",
          headers: { Accept: "application/json" },
          body: new URLSearchParams(new FormData(form)),
        })
        const data = await response.json()
        if (response.ok) $("[data-cart-count]").textContent = data.cartCount
        showToast(response.ok ? `${form.dataset.add} added to your cart` : data.message, response.ok)
      } catch {
        // 세션이 끝났거나 연결이 끊기면 기본 방식으로 다시 보냅니다.
        form.submit()
      } finally {
        button.disabled = false
      }
    })
  })

  // ---------- 수량 버튼 ----------
  $$("[data-stepper]").forEach((stepper) => {
    const input = $("input", stepper)
    $$("button", stepper).forEach((button) => {
      button.hidden = false
      button.addEventListener("click", () => {
        const next = Number(input.value || 0) + Number(button.dataset.step)
        input.value = Math.min(Number(input.max), Math.max(Number(input.min), next))
        input.dispatchEvent(new Event("change", { bubbles: true }))
      })
    })
  })

  // 상세 화면: 수량에 맞춰 금액 표시 (실제 금액은 서버가 다시 계산합니다)
  const subtotal = $("[data-subtotal]")
  if (subtotal) {
    const input = $("[data-stepper] input")
    input.addEventListener("change", () => {
      const cents = Math.round(Number(subtotal.dataset.subtotal) * 100) * Number(input.value)
      subtotal.textContent = `$${(cents / 100).toFixed(2)}`
    })
  }

  // 장바구니: 수량을 바꾸면 바로 저장
  $$("form[data-autosubmit]").forEach((form) => {
    $("button[type=submit]", form).hidden = true
    let timer
    form.addEventListener("change", () => {
      clearTimeout(timer)
      timer = setTimeout(() => form.requestSubmit(), 450)
    })
  })

  // ---------- 메뉴: 분류, 검색, 정렬 ----------
  const tools = $("[data-tools]")
  if (tools) {
    tools.hidden = false
    const groups = $$("[data-group]").map((section) => ({
      section,
      grid: $("[data-meals]", section),
      meals: $$("[data-meal]", section),
    }))
    const chips = $$("[data-category]", tools)
    const search = $("input", tools)
    const sort = $("select", tools)
    const sorters = {
      featured: () => 0,
      "price-asc": (a, b) => a.dataset.price - b.dataset.price,
      "price-desc": (a, b) => b.dataset.price - a.dataset.price,
      time: (a, b) => a.dataset.time - b.dataset.time,
    }

    const update = () => {
      const category = chips.find((chip) => chip.ariaPressed === "true").dataset.category
      const word = search.value.trim().toLowerCase()
      let count = 0
      groups.forEach(({ section, grid, meals }) => {
        let shown = 0
        meals.forEach((meal) => {
          meal.hidden = !meal.dataset.text.toLowerCase().includes(word)
          if (!meal.hidden) shown++
        })
        section.hidden = shown === 0 || Boolean(category && section.dataset.group !== category)
        if (!section.hidden) count += shown
        grid.append(...[...meals].sort(sorters[sort.value]))
      })
      $("[data-result]").textContent = `${count} ${count === 1 ? "meal" : "meals"}`
      $("[data-no-result]").hidden = count > 0
    }

    chips.forEach((chip) =>
      chip.addEventListener("click", () => {
        chips.forEach((other) => (other.ariaPressed = String(other === chip)))
        update()
      })
    )
    search.addEventListener("input", update)
    sort.addEventListener("change", update)
    update() // 뒤로 가기로 돌아오면 브라우저가 남겨 둔 검색어를 반영
  }

  // 결제 결과를 기다리는 동안 화면을 새로고침합니다. 1분이 지나면 멈춥니다.
  const waiting = $("[data-refresh]")
  if (waiting) {
    const key = `refresh:${location.pathname}`
    const count = Number(sessionStorage.getItem(key)) + 1
    sessionStorage.setItem(key, count)
    if (count <= 15) setTimeout(() => location.reload(), waiting.dataset.refresh * 1000)
  }

  // ---------- 주문과 삭제 ----------
  $$("form[data-once]").forEach((form) =>
    form.addEventListener("submit", () => ($("button", form).disabled = true))
  )
  $$("form[data-confirm]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      if (!window.confirm(form.dataset.confirm)) event.preventDefault()
    })
  )
  // 뒤로 가기로 돌아왔을 때 버튼이 눌린 상태로 남지 않게 합니다.
  window.addEventListener("pageshow", () => $$("form[data-once] button").forEach((b) => (b.disabled = false)))
})()

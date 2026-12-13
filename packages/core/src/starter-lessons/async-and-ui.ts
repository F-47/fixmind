import type { StarterLessonSpec } from "./spec.js";

export const ASYNC_AND_UI_LESSONS: StarterLessonSpec[] = [
  {
    title: "Await the body, not just the response",
    context:
      "You were loading a user's profile from an API and showing their name. The request came back with status 200, yet the page showed `undefined` for every field, with no error in the console.",
    problem:
      "Every field read from the API response was `undefined`, even though the request succeeded.",
    mistake: "Treated the result of `await fetch(url)` as if it were the parsed data.",
    conceptExplanation:
      "An HTTP response arrives in two parts: first the **headers** (status, content type), then the **body**, which can be large and streams in afterward. `fetch()` resolves as soon as the headers arrive, so you can check `res.ok` early. What you get back is a `Response` *envelope*, not your data: the body is still unread inside it, and you read it with a second await such as `res.json()` or `res.text()`. `Response` simply has no `name` property, which is why you saw `undefined` instead of an error.",
    rootCause:
      "The code read fields off the `Response` object, which only holds headers and an unread body stream.",
    fixSummary:
      "Await `res.json()` before touching the data, so the code works with the parsed body instead of the header-only envelope.",
    howToSpot:
      "The status is 200 and the network tab shows the right JSON, but your code sees `undefined`. Log the value: if it prints `Response { status: 200, ok: true, body: ReadableStream }`, you're holding the envelope, not the data.",
    relatedPitfalls:
      "- Calling `res.json()` twice: a body can only be read once.\n- Assuming `fetch` rejects on 404 or 500. It doesn't; check `res.ok`.\n- Moving from axios, which parses the body for you, to `fetch`, which doesn't.",
    takeaway: "fetch() resolves on headers, not on a parsed body.",
    mistakePattern: "Missing await",
    whenNotApplicable:
      "Does not apply to libraries that already parse the body, like axios, or to code that deliberately streams the body.",
    concepts: ["async timing", "HTTP"],
    badCodeExample: "const data = await fetch(url);\nconsole.log(data.name); // undefined",
    goodCodeExample:
      "const res = await fetch(url);\nconst data = await res.json();\nconsole.log(data.name);",
    codeExplanation:
      "The broken version reads a field off the Response envelope. The fixed version waits for the body to be decoded first.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why `fetch` hands you a `Response` before your data has arrived.",
        expectedAnswer:
          "Headers arrive first, so fetch resolves early to let you check the status. The body streams in afterward and needs its own await (res.json(), res.text()).",
      },
      {
        question:
          "A wrapper returns `await fetch(...)` directly and callers read `.userId` off it. What is wrong and how do you fix the wrapper?",
        expectedAnswer:
          "Callers get a Response, not parsed data. The wrapper should return `await res.json()` so callers receive decoded data.",
      },
    ],
  },
  {
    title: "Off-by-one on the last element",
    context:
      "A list of results was split into pages of ten. Every page quietly showed nine items, and the missing ones never appeared on any page.",
    problem: "The last item of every page was silently dropped.",
    mistake: "Subtracted 1 from the end index passed to `slice`, treating the end as inclusive.",
    conceptExplanation:
      "Most JavaScript range APIs, including `slice(start, end)` and `substring`, use **half-open ranges**: they include `start` and stop just *before* `end`. That convention is deliberate. One page's end is exactly the next page's start, and `end - start` is the number of items, so page math needs no `+ 1` or `- 1`. Subtracting 1, as you would for an inclusive range, removes a real element from every slice.",
    rootCause:
      "The end bound was computed as `start + pageSize - 1`, so `slice`, which already excludes its end, dropped one more element than intended.",
    fixSummary:
      "Pass `start + pageSize` as the exclusive end, because half-open ranges already stop before the end index; no adjustment is needed.",
    howToSpot:
      "Every page is exactly one item short, and it's always the last one. Log the bounds: if `end - start` is one less than the page size, an inclusive-range adjustment crept in.",
    relatedPitfalls:
      "- `for (let i = 0; i <= list.length; i++)` reads one element past the end.\n- Mixing APIs with different conventions, such as an inclusive SQL `BETWEEN` next to an exclusive `slice`.\n- Computing the last page as `Math.floor(total / size)` and losing a partial final page.",
    takeaway: "Slice ends are exclusive; subtracting 1 drops a real element.",
    mistakePattern: "Off-by-one",
    whenNotApplicable:
      "Does not apply to APIs that document an inclusive end, like SQL `BETWEEN`, or to intentionally trimmed views.",
    concepts: ["bounds", "collections"],
    badCodeExample: "const page = items.slice(start, start + pageSize - 1);",
    goodCodeExample: "const page = items.slice(start, start + pageSize);",
    codeExplanation:
      "slice already treats the end as exclusive, so subtracting one removes a real element instead of adjusting a bound.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why half-open ranges make pagination math simpler than inclusive ranges.",
        expectedAnswer:
          "With half-open ranges, one page's end is the next page's start and end minus start is the item count, so no +1 or -1 adjustments are needed.",
      },
      {
        question:
          "A loop `for (let i = 0; i <= list.length; i++)` reads list[i] once too often. What two standard shapes avoid this class of bug?",
        expectedAnswer:
          "Use `< list.length` for index loops, or iterate the values directly (`for (const item of list)`), so there is no inclusive/exclusive decision to get wrong.",
      },
    ],
  },
  {
    title: "Stale closure over changing state",
    context:
      "A search box auto-saved the user's query every second. No matter what the user typed, every save sent the very first value they had entered.",
    problem: "A timer callback kept using the first value of a piece of state.",
    mistake:
      "Read a state variable inside a `setInterval` callback that was created once and never re-created.",
    conceptExplanation:
      "A JavaScript function **closes over** the variables in scope at the moment it is created: it keeps a reference to *that* binding. In React, every render creates fresh variables, so `query` in render 5 is a different variable from `query` in render 1. An interval set up once in an effect with `[]` dependencies keeps the function from the first render forever, and that function only ever sees the first render's `query`. State updates create new variables but never reach the old closure.",
    rootCause:
      "The interval was created on mount and never re-created, so its callback read the first render's `query` binding on every tick.",
    fixSummary:
      "Read the current value through a ref, or re-create the interval when the value changes, so each tick sees the latest value instead of a snapshot from creation time.",
    howToSpot:
      "A timer, socket handler, or event listener keeps acting on an old value while the UI shows the new one. Check where the callback was created: if it was created once (an effect with `[]`), it's reading stale variables.",
    relatedPitfalls:
      "- Event listeners added once in `useEffect(..., [])` that read props or state.\n- `setCount(count + 1)` inside a long-lived callback; use `setCount((c) => c + 1)` instead.\n- Debounced or throttled functions created on the first render only.",
    takeaway:
      "A long-lived callback sees the values from when it was created, not the current ones.",
    mistakePattern: "Stale closure",
    whenNotApplicable:
      "Does not apply when the captured value is meant to stay constant for the callback's lifetime, like a static config.",
    concepts: ["closures", "React effects"],
    badCodeExample:
      "useEffect(() => {\n  const id = setInterval(() => save(query), 1000);\n  return () => clearInterval(id);\n}, []);",
    goodCodeExample:
      "const queryRef = useRef(query);\nqueryRef.current = query;\nuseEffect(() => {\n  const id = setInterval(() => save(queryRef.current), 1000);\n  return () => clearInterval(id);\n}, []);",
    codeExplanation:
      "The broken version freezes the first query value. The fixed version reads it through a ref, so each tick sees the latest one.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why an interval created in `useEffect(..., [])` keeps seeing the first value of a state variable.",
        expectedAnswer:
          "The callback closes over the variables of the render it was created in. Later renders create new variables, but the interval keeps the first render's function, so it never sees them.",
      },
      {
        question:
          "An event handler registered once in useEffect always filters by the initial filter state. Name two independent fixes.",
        expectedAnswer:
          "Keep the value in a ref that the handler reads at call time, or add the value to the effect's dependencies so the handler is re-registered when it changes.",
      },
    ],
  },
  {
    title: "Reading browser-only state during render",
    context:
      "A server-rendered site remembered each visitor's theme. On some pages the server crashed with 'localStorage is not defined', and on others the page flashed the wrong theme on load.",
    problem:
      "The server threw 'localStorage is not defined', and pages flashed the wrong content on load.",
    mistake: "Called a browser API directly while the component was rendering.",
    conceptExplanation:
      "With server-side rendering, your component runs **twice in two places**. First it runs on the server, which has no `window`, `document`, or `localStorage`, to produce HTML. Then the browser **hydrates** that HTML: React renders the component again and expects exactly the same output so it can attach to the existing markup. Code that reads browser state during render either crashes on the server or makes the browser's first render differ from the server's HTML, which React reports as a hydration mismatch. Effects run only in the browser, after hydration, so that's where browser state belongs.",
    rootCause:
      "The component read `localStorage` during render, which runs on the server too, where the API does not exist.",
    fixSummary:
      "Move browser-API reads into an effect so they run only in the browser after hydration, while the first render produces identical markup on server and client.",
    howToSpot:
      "Errors like 'window is not defined' or 'localStorage is not defined' in server logs, or a hydration mismatch warning plus a flash of different content on load. Search the render path for `window`, `document`, or `localStorage`.",
    relatedPitfalls:
      "- Reading `window.innerWidth` during render to pick a layout.\n- Rendering `Date.now()` or `Math.random()` directly, which also differ between server and client.\n- Third-party libraries that touch `window` when they're imported.",
    takeaway: "Browser APIs run after hydration, never during render.",
    mistakePattern: "Environment boundary",
    whenNotApplicable:
      "Does not apply to code that only ever runs in the browser, like event handlers or client-only bundles.",
    concepts: ["SSR", "hydration"],
    badCodeExample:
      "function Theme() {\n  const theme = localStorage.getItem('theme');\n  return <div data-theme={theme} />;\n}",
    goodCodeExample:
      "function Theme() {\n  const [theme, setTheme] = useState<string | null>(null);\n  useEffect(() => setTheme(localStorage.getItem('theme')), []);\n  return <div data-theme={theme ?? 'light'} />;\n}",
    codeExplanation:
      "The broken version reads storage during render. The fixed version reads it after mount, so the server never makes the browser call.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate what hydration is and why the first browser render must match the server's HTML.",
        expectedAnswer:
          "The browser re-runs the components to attach to the server's HTML instead of rebuilding it. If the output differs, React can't reuse the markup cleanly, so it warns and repaints.",
      },
      {
        question:
          "A component reads window.innerWidth during render and the page flashes a different layout after hydration. Why does the flash happen?",
        expectedAnswer:
          "The server has no real window, so its HTML uses a different layout than the browser computes. The value must be read in an effect so the markup matches until the measurement arrives.",
      },
    ],
  },
  {
    title: "Missing cleanup leaks subscriptions",
    context:
      "A dashboard page listened for live updates from a socket. After navigating back and forth a few times, every update triggered several re-renders and memory kept growing.",
    problem: "Event handlers piled up after navigation, causing duplicate work and growing memory.",
    mistake: "Subscribed to an event inside an effect without returning a cleanup function.",
    conceptExplanation:
      "An effect's setup runs every time the component mounts, and in development with Strict Mode, React mounts components twice on purpose to expose exactly this bug. A subscription such as `socket.on(...)`, `addEventListener`, or `setInterval` lives **outside** the component, on an object that outlives it. When the component unmounts, React only removes what it owns; your listener stays attached. The function you return from an effect is React's hook for undoing the setup. Without it, every mount adds one more listener that is never removed.",
    rootCause:
      "Each mount added another listener to a long-lived socket, and nothing removed the old ones when the component unmounted.",
    fixSummary:
      "Return the unsubscribe from the effect, so every setup is paired with a teardown and remounts can't accumulate handlers.",
    howToSpot:
      "Handlers fire two or more times per event, the count grows with navigation, or memory climbs steadily. In development with Strict Mode, a handler that fires twice right after load is the classic sign of a missing cleanup.",
    relatedPitfalls:
      "- `setInterval` without `clearInterval`, which keeps ticking after unmount.\n- `window.addEventListener` with an inline arrow function that `removeEventListener` can never match.\n- Observers (`ResizeObserver`, `IntersectionObserver`) that are never disconnected.",
    takeaway: "Every subscribe in an effect needs a matching unsubscribe in its cleanup.",
    mistakePattern: "Missing cleanup",
    whenNotApplicable:
      "Does not apply to global listeners installed once for the whole app's lifetime, or to APIs that clean up automatically.",
    concepts: ["resource cleanup", "React effects"],
    badCodeExample: "useEffect(() => {\n  socket.on('update', setRows);\n}, []);",
    goodCodeExample:
      "useEffect(() => {\n  socket.on('update', setRows);\n  return () => socket.off('update', setRows);\n}, []);",
    codeExplanation:
      "The broken version adds a handler on every mount. The fixed version removes that exact handler on unmount.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why a listener added in an effect survives after the component is gone.",
        expectedAnswer:
          "The listener is attached to an object that outlives the component, like a socket or window. React only cleans up what it owns, so you must remove the listener in the effect's cleanup.",
      },
      {
        question:
          "`window.addEventListener('resize', () => measure())` is paired with `removeEventListener('resize', () => measure())` in cleanup, but the leak remains. Why?",
        expectedAnswer:
          "Each arrow function is a new function, so removeEventListener is given a different reference and removes nothing. Store the handler in a variable and pass that same reference to both calls.",
      },
    ],
  },
  {
    title: "Race between two async requests",
    context:
      "Clicking quickly through a list of records opened a detail panel for each one. Sometimes the panel showed the record clicked before, not the one currently selected.",
    problem: "The detail view sometimes showed data for a previously selected item.",
    mistake: "Started a request per selection and applied whichever response arrived last.",
    conceptExplanation:
      "Network requests don't finish in the order they started. A request for item A can take 800 ms while a later request for item B takes 100 ms, so B's response lands first and A's lands after it. If every response is written straight into state, the **last one to finish** wins, not the **last one requested**. The code has to decide which responses are still relevant: either cancel outdated requests or ignore responses that no longer match the current selection.",
    rootCause:
      "An older, slower response resolved after the newer one and overwrote it, because nothing marked the old request as outdated.",
    fixSummary:
      "Mark each request stale when the selection changes (or abort it), so a late response from an old request is ignored instead of overwriting the current data.",
    howToSpot:
      "Wrong data appears only when you click quickly or the network is slow. Throttle the network in devtools and click rapidly; if the final view doesn't match the final click, responses are racing.",
    relatedPitfalls:
      "- Search-as-you-type showing results for an earlier, shorter query.\n- Two saves in flight where the older one lands last and reverts a change.\n- Applying a response after the component has already unmounted.",
    takeaway: "Concurrent requests need cancellation or a staleness check before applying results.",
    mistakePattern: "Async race",
    whenNotApplicable:
      "Does not apply to request queues that run one at a time by design, or to reads where last-write-wins is acceptable.",
    concepts: ["async race", "cancellation"],
    badCodeExample: "useEffect(() => {\n  fetchItem(id).then(setItem);\n}, [id]);",
    goodCodeExample:
      "useEffect(() => {\n  let stale = false;\n  fetchItem(id).then((item) => {\n    if (!stale) setItem(item);\n  });\n  return () => {\n    stale = true;\n  };\n}, [id]);",
    codeExplanation:
      "The broken version applies any response that arrives. The fixed version marks the old effect stale on cleanup and drops responses that arrive after the selection changed.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why 'the last response wins' is different from 'the last request wins'.",
        expectedAnswer:
          "Requests can finish in any order, so the last response to arrive may belong to an earlier request. Only a staleness check or cancellation ties the result to the latest request.",
      },
      {
        question: "Why does a staleness flag sometimes fall short where AbortController does not?",
        expectedAnswer:
          "A flag only ignores the stale response; the request still runs and uses the server and network. AbortController cancels the request itself.",
      },
    ],
  },
];

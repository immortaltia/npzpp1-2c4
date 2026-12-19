import { useEffect, useMemo, useState } from "react";
import { api, getErrorMessage } from "../api/client";
import { EventCard } from "../components/EventCard";
import { Pagination } from "../components/Pagination";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { EventItem, Paginated } from "../types";
import "./Home.scss";

const CATEGORIES = [
  "Music",
  "Tech",
  "Sports",
  "Art",
  "Business",
  "Food",
  "Community",
];

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 400;

export function Home() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [category, setCategory] = useState("");
  const [mode, setMode] = useState("");
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const [totalPages, setTotalPages] = useState(0);

  const search = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const filterKey = JSON.stringify([search, category, mode]);
  const page = pageState.key === filterKey ? pageState.page : 1;

  function setPage(next: number) {
    setPageState({ key: filterKey, page: next });
  }

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (category) params.set("category", category);
    if (mode) params.set("mode", mode);
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));
    return params.toString();
  }, [search, category, mode, page]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .get<Paginated<EventItem>>(`/events?${query}`)
      .then((data) => {
        if (cancelled) return;
        if (data.totalPages > 0 && data.page > data.totalPages) {
          setPageState({ key: filterKey, page: data.totalPages });
          return;
        }
        setEvents(data.items);
        setTotalPages(data.totalPages);
      })
      .catch((err) => {
        if (!cancelled) {
          setEvents([]);
          setTotalPages(0);
          setError(getErrorMessage(err, "Could not load events"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, filterKey]);

  function goToPage(next: number) {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="page home">
      <section className="home__hero container">
        <h1>
          Find your next
          <br />
          gathering.
        </h1>
        <p>
          Concerts, workshops, meetups and everything between — hosted by
          people in your community.
        </p>
      </section>

      <section className="container home__filters">
        <input
          type="text"
          placeholder="Search events, topics, tags..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="home__search"
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="">Online & offline</option>
          <option value="online">Online only</option>
          <option value="offline">In person only</option>
        </select>
      </section>

      <section className="container home__list">
        {loading && <p className="home__status">Loading events…</p>}
        {!loading && error && <p className="home__status">{error}</p>}
        {!loading && !error && events.length === 0 && (
          <p className="home__status">
            No events match yet. Be the first to host one.
          </p>
        )}
        {events.map((event) => (
          <EventCard key={event.id} event={event} />
        ))}
      </section>

      <div className="container">
        <Pagination
          page={page}
          totalPages={totalPages}
          disabled={loading}
          onChange={goToPage}
        />
      </div>
    </div>
  );
}

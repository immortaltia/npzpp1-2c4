import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, getErrorMessage } from "../api/client";
import { EventItem } from "../types";
import { isHttpUrl } from "../utils/url";
import "./EventForm.scss";

const CATEGORIES = [
  "Music",
  "Tech",
  "Sports",
  "Art",
  "Business",
  "Food",
  "Community",
];

interface FormState {
  title: string;
  description: string;
  category: string;
  startDate: string;
  location: string;
  isOnline: boolean;
  onlineUrl: string;
  coverImage: string;
  tags: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  description: "",
  category: CATEGORIES[0],
  startDate: "",
  location: "",
  isOnline: false,
  onlineUrl: "",
  coverImage: "",
  tags: "",
};

export function EventForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const originalStart = useRef("");

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setLoadError("");
    api
      .get<EventItem>(`/events/${id}`)
      .then((event) => {
        const localStart = toLocalInput(event.startDate);
        originalStart.current = localStart;
        setForm({
          title: event.title,
          description: event.description,
          category: event.category,
          startDate: localStart,
          location: event.location,
          isOnline: event.isOnline,
          onlineUrl: event.onlineUrl ?? "",
          coverImage: event.coverImage ?? "",
          tags: event.tags,
        });
      })
      .catch((err) => setLoadError(getErrorMessage(err, "Could not load event")))
      .finally(() => setLoading(false));
  }, [id]);

  function toLocalInput(iso: string): string {
    const date = new Date(iso);
    const offset = date.getTimezoneOffset();
    const local = new Date(date.getTime() - offset * 60000);
    return local.toISOString().slice(0, 16);
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const startDate = new Date(form.startDate);
      if (Number.isNaN(startDate.getTime())) {
        throw new Error("Enter a valid date and time");
      }

      const startChanged = !isEdit || form.startDate !== originalStart.current;
      if (startChanged && startDate.getTime() <= Date.now()) {
        throw new Error("Start date must be in the future");
      }

      const onlineUrl = form.onlineUrl.trim();
      const coverImage = form.coverImage.trim();
      const location = form.location.trim();
      if (form.isOnline && !onlineUrl) {
        throw new Error("Enter the link to your online event");
      }
      if (!form.isOnline && !location) {
        throw new Error("Enter the event location");
      }
      if (onlineUrl && !isHttpUrl(onlineUrl)) {
        throw new Error("Online link must start with http:// or https://");
      }
      if (coverImage && !isHttpUrl(coverImage)) {
        throw new Error("Cover image URL must start with http:// or https://");
      }

      const payload = {
        title: form.title,
        description: form.description,
        category: form.category,
        startDate: startDate.toISOString(),
        location: form.isOnline ? "" : location,
        isOnline: form.isOnline,
        onlineUrl: form.isOnline ? onlineUrl : undefined,
        coverImage: coverImage || undefined,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      };

      if (isEdit) {
        const updated = await api.put<EventItem>(`/events/${id}`, payload);
        navigate(`/events/${updated.id}`);
      } else {
        const created = await api.post<EventItem>("/events", payload);
        navigate(`/events/${created.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save event");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="page container">Loading…</div>;
  }

  if (loadError) {
    return (
      <div className="page container">
        <p className="error-text">{loadError}</p>
        <Link to="/dashboard" className="btn btn-outline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="page event-form container">
      <h1>{isEdit ? "Edit event" : "Host a new event"}</h1>
      <p className="event-form__subtitle">
        Tell people what to expect and when to show up.
      </p>
      <form onSubmit={handleSubmit}>
        {error && <p className="error-text">{error}</p>}

        <div className="field">
          <label htmlFor="title">Title</label>
          <input
            id="title"
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            required
          />
        </div>

        <div className="event-form__row">
          <div className="field">
            <label htmlFor="category">Category</label>
            <select
              id="category"
              value={form.category}
              onChange={(e) => update("category", e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="startDate">Date and time</label>
            <input
              id="startDate"
              type="datetime-local"
              value={form.startDate}
              onChange={(e) => update("startDate", e.target.value)}
              required
            />
          </div>
        </div>

        <div className="field field--checkbox">
          <label>
            <input
              type="checkbox"
              checked={form.isOnline}
              onChange={(e) => update("isOnline", e.target.checked)}
            />
            This is an online event
          </label>
        </div>

        {form.isOnline ? (
          <div className="field">
            <label htmlFor="onlineUrl">Online link</label>
            <input
              id="onlineUrl"
              value={form.onlineUrl}
              onChange={(e) => update("onlineUrl", e.target.value)}
              placeholder="https://"
              required
            />
          </div>
        ) : (
          <div className="field">
            <label htmlFor="location">Location</label>
            <input
              id="location"
              value={form.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder="Venue name and address"
              required
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="coverImage">Cover image URL</label>
          <input
            id="coverImage"
            value={form.coverImage}
            onChange={(e) => update("coverImage", e.target.value)}
            placeholder="https://"
          />
        </div>

        <div className="field">
          <label htmlFor="tags">Tags</label>
          <input
            id="tags"
            value={form.tags}
            onChange={(e) => update("tags", e.target.value)}
            placeholder="comma, separated, tags"
          />
        </div>

        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting
            ? "Saving…"
            : isEdit
            ? "Save changes"
            : "Publish event"}
        </button>
      </form>
    </div>
  );
}

import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError, getErrorMessage } from "../api/client";
import { isHttpUrl } from "../utils/url";
import { useAuth } from "../context/AuthContext";
import { Attendee, EventItem, Review, Rsvp, RsvpStatus } from "../types";
import "./EventDetail.scss";

const STATUS_LABELS: Record<RsvpStatus, string> = {
  GOING: "Going",
  INTERESTED: "Interested",
  NOT_GOING: "Not going",
};

export function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState<EventItem | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [myRsvp, setMyRsvp] = useState<Rsvp | null>(null);
  const [loading, setLoading] = useState(true);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [loadError, setLoadError] = useState<{
    message: string;
    notFound: boolean;
  } | null>(null);
  const [actionError, setActionError] = useState("");

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  useEffect(() => {
    if (!id) return;
    load();
  }, [id, user]);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const [eventData, attendeeData, reviewData] = await Promise.all([
        api.get<EventItem>(`/events/${id}`),
        api.get<Attendee[]>(`/events/${id}/attendees`),
        api.get<Review[]>(`/events/${id}/reviews`),
      ]);
      setEvent(eventData);
      setAttendees(attendeeData);
      setReviews(reviewData);

      if (user) {
        const rsvp = await api.get<Rsvp | null>(`/events/${id}/rsvp/me`);
        setMyRsvp(rsvp);
      } else {
        setMyRsvp(null);
      }
    } catch (err) {
      setLoadError({
        message: getErrorMessage(err, "Could not load event"),
        notFound: err instanceof ApiError && err.status === 404,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleRsvp(status: RsvpStatus) {
    if (!user) {
      navigate("/login");
      return;
    }
    setRsvpBusy(true);
    setActionError("");
    try {
      const rsvp = await api.post<Rsvp>(`/events/${id}/rsvp`, { status });
      setMyRsvp(rsvp);
      const [attendeeData, eventData] = await Promise.all([
        api.get<Attendee[]>(`/events/${id}/attendees`),
        api.get<EventItem>(`/events/${id}`),
      ]);
      setAttendees(attendeeData);
      setEvent(eventData);
    } catch (err) {
      setActionError(getErrorMessage(err, "Could not update your RSVP"));
    } finally {
      setRsvpBusy(false);
    }
  }

  async function handleDelete() {
    if (!event) return;
    if (!confirm("Cancel and delete this event permanently?")) return;
    setActionError("");
    try {
      await api.delete(`/events/${event.id}`);
      navigate("/dashboard");
    } catch (err) {
      setActionError(getErrorMessage(err, "Could not delete the event"));
    }
  }

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault();
    setReviewError("");
    setReviewSubmitting(true);
    try {
      const review = await api.post<Review>(`/events/${id}/reviews`, {
        rating,
        comment,
      });
      setReviews((prev) => [review, ...prev]);
      setComment("");
      setRating(5);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Could not post review");
    } finally {
      setReviewSubmitting(false);
    }
  }

  if (loading) {
    return <div className="page container">Loading…</div>;
  }

  if (loadError || !event) {
    return (
      <div className="page container">
        <p className="error-text">
          {loadError?.notFound
            ? "Event not found."
            : loadError?.message ?? "Could not load event."}
        </p>
        {loadError?.notFound ? (
          <Link to="/" className="btn btn-outline">
            Back to events
          </Link>
        ) : (
          <button className="btn btn-outline" onClick={load}>
            Try again
          </button>
        )}
      </div>
    );
  }

  const isOwner = user?.id === event.organizerId;
  const date = new Date(event.startDate);
  const tags = event.tags.split(",").filter(Boolean);
  const eventStarted = date.getTime() <= Date.now();
  const hasReviewed = !!user && reviews.some((r) => r.user.id === user.id);
  const canReview = !!user && !isOwner && eventStarted && !hasReviewed;
  let reviewNote = "";
  if (user && !isOwner) {
    if (hasReviewed) {
      reviewNote = "You have already reviewed this event.";
    } else if (!eventStarted) {
      reviewNote = "Reviews open once the event has started.";
    }
  }
  const avgRating = reviews.length
    ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
    : null;

  return (
    <div className="page event-detail container">
      <div className="event-detail__header">
        <div>
          <span className="event-detail__category">{event.category}</span>
          <h1>{event.title}</h1>
          <p className="event-detail__meta">
            {date.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}{" "}
            ·{" "}
            {date.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <p className="event-detail__meta">
            {event.isOnline ? "Online event" : event.location}
          </p>
          <p className="event-detail__meta">Hosted by {event.organizer.name}</p>
        </div>

        {isOwner && (
          <div className="event-detail__owner-actions">
            <Link to={`/events/${event.id}/edit`} className="btn btn-outline">
              Edit
            </Link>
            <button className="btn btn-ghost" onClick={handleDelete}>
              Delete
            </button>
          </div>
        )}
      </div>

      {tags.length > 0 && (
        <div className="event-detail__tags">
          {tags.map((tag) => (
            <span key={tag} className="event-detail__tag">
              {tag}
            </span>
          ))}
        </div>
      )}

      {!isOwner && (
        <div className="event-detail__rsvp">
          {(["GOING", "INTERESTED", "NOT_GOING"] as RsvpStatus[]).map((status) => (
            <button
              key={status}
              className={
                myRsvp?.status === status
                  ? "btn btn-primary"
                  : "btn btn-outline"
              }
              disabled={rsvpBusy}
              onClick={() => handleRsvp(status)}
            >
              {STATUS_LABELS[status]}
            </button>
          ))}
        </div>
      )}

      {actionError && <p className="error-text">{actionError}</p>}

      <div className="event-detail__body">
        <section className="event-detail__description">
          <h2>About this event</h2>
          <p>{event.description}</p>

          {event.isOnline && event.onlineUrl && isHttpUrl(event.onlineUrl) && (isOwner || myRsvp?.status === "GOING") && (
            <p className="event-detail__link">
              Join link: <a href={event.onlineUrl}>{event.onlineUrl}</a>
            </p>
          )}
        </section>

        <aside className="event-detail__sidebar">
          <div className="event-detail__card">
            <h3>{attendees.length} going</h3>
            <ul className="event-detail__attendees">
              {attendees.slice(0, 8).map((a) => (
                <li key={a.id}>{a.user.name}</li>
              ))}
              {attendees.length === 0 && <li>No one yet — be the first.</li>}
            </ul>
          </div>
        </aside>
      </div>

      <section className="event-detail__reviews">
        <h2>
          Reviews{avgRating && <span> · {avgRating} / 5</span>}
        </h2>

        {reviewNote && <p className="event-detail__review-note">{reviewNote}</p>}

        {canReview && (
          <form className="event-detail__review-form" onSubmit={handleReviewSubmit}>
            {reviewError && <p className="error-text">{reviewError}</p>}
            <div className="field">
              <label htmlFor="rating">Rating</label>
              <select
                id="rating"
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="comment">Comment</label>
              <textarea
                id="comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={reviewSubmitting}>
              {reviewSubmitting ? "Posting…" : "Post review"}
            </button>
          </form>
        )}

        <ul className="event-detail__review-list">
          {reviews.map((review) => (
            <li key={review.id}>
              <div className="event-detail__review-head">
                <strong>{review.user.name}</strong>
                <span>{review.rating} / 5</span>
              </div>
              <p>{review.comment}</p>
            </li>
          ))}
          {reviews.length === 0 && <li className="event-detail__no-reviews">No reviews yet.</li>}
        </ul>
      </section>
    </div>
  );
}

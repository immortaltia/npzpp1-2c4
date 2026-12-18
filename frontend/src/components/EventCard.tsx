import { Link } from "react-router-dom";
import { EventItem } from "../types";
import { formatDay, formatMonth, formatTime } from "../utils/date";
import { CoverImage } from "./CoverImage";
import "./EventCard.scss";

interface Props {
  event: EventItem;
}

export function EventCard({ event }: Props) {
  const date = new Date(event.startDate);
  const day = formatDay(date);
  const month = formatMonth(date);
  const time = formatTime(date);

  return (
    <Link to={`/events/${event.id}`} className="event-card">
      <div className="event-card__date">
        <span className="event-card__month">{month}</span>
        <span className="event-card__day">{day}</span>
        <span className="event-card__time">{time}</span>
      </div>
      <div className="event-card__stub" />
      <div className="event-card__body">
        <span className="event-card__category">{event.category}</span>
        <h3 className="event-card__title">{event.title}</h3>
        <p className="event-card__meta">
          {event.isOnline ? "Online" : event.location}
        </p>
        <div className="event-card__footer">
          <span>{event._count.rsvps} going</span>
          <span>by {event.organizer.name}</span>
        </div>
      </div>
      <CoverImage src={event.coverImage} className="event-card__cover" />
    </Link>
  );
}

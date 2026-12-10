"use client";

import type { NotificationRecord } from "@/domain/schemas";

interface NotificationsListProps {
  notifications: NotificationRecord[];
  onMarkRead: (id: string) => void;
}

export function NotificationsList({ notifications, onMarkRead }: NotificationsListProps) {
  return (
    <div>
      <h3 style={{ margin: "0 0 0.5rem", fontSize: "1rem" }}>In-App Notifications</h3>
      {notifications.length === 0 ? (
        <p className="hint">No notifications yet.</p>
      ) : (
        <ul className="item-list">
          {notifications.map((note) => (
            <li key={note.id} className="subcard">
              <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                <strong>{note.title}</strong>
                {note.read ? (
                  <span className="badge">Read</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onMarkRead(note.id)}
                  >
                    Mark read
                  </button>
                )}
              </div>
              <p style={{ margin: "0.35rem 0 0", fontSize: "0.9rem" }}>{note.message}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

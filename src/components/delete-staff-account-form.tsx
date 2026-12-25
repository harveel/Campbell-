"use client";

import type { FormEvent } from "react";

export function DeleteStaffAccountForm({ userId, email, action }: {
  userId: string;
  email: string;
  action: (formData: FormData) => void | Promise<void>;
}) {
  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(`Permanently delete the staff account for ${email}? Their sign-in will be removed. Existing documents remain, with this account removed from their owner field.`)) {
      event.preventDefault();
    }
  }

  return <form action={action} onSubmit={confirmDelete}>
    <input type="hidden" name="userId" value={userId} />
    <button className="staff-action delete-staff-action" type="submit" aria-label={`Delete staff account for ${email}`}>Delete</button>
  </form>;
}

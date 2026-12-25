/** Goes to the first field with a problem, once the fields are marked. */
export function focusInvalid(form: HTMLFormElement) {
	requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
}

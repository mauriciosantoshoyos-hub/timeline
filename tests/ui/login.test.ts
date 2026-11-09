import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it } from 'vitest';
import LoginForm from '../../src/lib/ui/LoginForm.svelte';

afterEach(cleanup);

it('offers a labeled password-only form with native submission', () => {
	const { container } = render(LoginForm);
	const password = screen.getByLabelText('Password');
	expect(password).toHaveAttribute('type', 'password');
	expect(password).toHaveAttribute('name', 'password');
	expect(password).toHaveAttribute('autocomplete', 'current-password');
	expect(password).toHaveValue('');
	expect(container.querySelector('form')).toHaveAttribute('method', 'POST');
	expect(screen.getByRole('button', { name: 'Sign in' })).toHaveAttribute('type', 'submit');
	expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('shows an accessible error as text without reflecting a password', () => {
	render(LoginForm, { error: 'Incorrect password. Try again.' });
	expect(screen.getByRole('alert')).toHaveTextContent('Incorrect password. Try again.');
	expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
	expect(screen.getByLabelText('Password')).toHaveValue('');
});

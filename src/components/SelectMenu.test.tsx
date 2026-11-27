import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SelectMenu } from './SelectMenu';

afterEach(cleanup);

describe('SelectMenu', () => {
  it('opens a themed listbox and reports the selected value', () => {
    const onChange = vi.fn();
    render(
      <SelectMenu
        ariaLabel="Theme"
        value="light"
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' }
        ]}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Theme' }));
    expect(screen.getByRole('listbox', { name: 'Theme' })).not.toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));
    expect(onChange).toHaveBeenCalledWith('dark');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

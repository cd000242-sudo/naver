/**
 * Lock rule for the key inputs of LEWORD "내 API 키".
 * A saved secret is masked and read-only until [보기]; an empty field, or one the user is typing into, stays open.
 */
export interface KeyFieldState {
    /** The field holds a secret (plain label fields such as sub_id are never locked). */
    secret: boolean;
    hasValue: boolean;
    /** [보기] was pressed. */
    revealed: boolean;
    /** The user typed into this field since the last load or save. */
    edited: boolean;
}

export function isKeyFieldLocked(state: KeyFieldState): boolean {
    return state.secret && state.hasValue && !state.revealed && !state.edited;
}

export function keyFieldInputType(state: KeyFieldState): 'text' | 'password' {
    return state.revealed || !state.secret ? 'text' : 'password';
}

/** A party code from the SpillArena lobby: four letters, and the room code of whatever game the party opens. */
export const PARTY_CODE = /^[ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;
export const ROOM_CODE = /^(?:\d{3}[A-Z]|[ABCDEFGHJKMNPQRSTVWXYZ]{4})$/;

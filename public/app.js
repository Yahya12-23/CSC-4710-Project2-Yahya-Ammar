const rooms = document.querySelector('[data-rooms]');

if (rooms) {
  const template = document.querySelector('#room-template');
  const updateRooms = () => {
    const sections = [...rooms.querySelectorAll('[data-room]')];
    sections.forEach((room, index) => {
      room.querySelector('legend').textContent = 'Room ' + (index + 1);
      room.querySelector('[data-remove-room]').hidden = sections.length === 1;
    });
  };

  document.querySelector('[data-add-room]').addEventListener('click', () => {
    rooms.append(template.content.cloneNode(true));
    updateRooms();
    rooms.lastElementChild.querySelector('input').focus();
  });

  rooms.addEventListener('click', event => {
    if (!event.target.matches('[data-remove-room]') || rooms.children.length === 1) return;
    const room = event.target.closest('[data-room]');
    const focusTarget = room.nextElementSibling || room.previousElementSibling;
    room.remove();
    updateRooms();
    focusTarget.querySelector('input').focus();
  });

  const photos = document.querySelector('input[name="photos"]');
  photos.addEventListener('change', () => {
    const tooMany = photos.files.length > 5;
    const tooLarge = [...photos.files].some(file => file.size > 3 * 1024 * 1024);
    photos.setCustomValidity(tooMany ? 'Choose five photos or fewer.' : tooLarge ? 'Each photo must be 3 MB or smaller.' : '');
    if (tooMany || tooLarge) photos.reportValidity();
  });

  updateRooms();
}

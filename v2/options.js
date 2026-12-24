// For comparing designs only. Remove this file and its script tag once the font and section are chosen.
{
  const bar = document.createElement("aside");
  bar.className = "options";
  bar.lang = "en";
  bar.ariaLabel = "Design options";
  const group = (title, names, pick) => {
    const box = document.createElement("div");
    box.role = "group";
    box.ariaLabel = title;
    const label = document.createElement("span");
    label.textContent = title;
    const buttons = names.map((name, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = name;
      b.ariaPressed = String(i === 0);
      b.onclick = () => {
        for (const other of buttons) other.ariaPressed = String(other === b);
        pick(i + 1);
      };
      return b;
    });
    box.append(label, ...buttons);
    return box;
  };
  bar.append(
    group("Font", ["1 Niramit", "2 Taviraj", "3 Plex"], (n) => (document.documentElement.dataset.font = n)),
    group("Emotions", ["1 Lanterns", "2 Breath", "3 Windows"], (n) => {
      const section = document.getElementById("release");
      section.dispatchEvent(new CustomEvent("design", { detail: n }));
      section.scrollIntoView();
    }),
  );
  document.body.append(bar);
}

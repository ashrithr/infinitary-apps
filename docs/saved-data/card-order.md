# The cards' order

The order the open cards stand in (`docs/renderer.md`,
"The cards' order") is the `card-order` settings row,
written only while it is `newest` or `oldest`,
so a profile with nothing chosen needs no migration.
An older build ignores the row and shows the most urgent card first, and any other value reads as most urgent first.
The appearance it hands a view carries `cardOrder` only for a view whose hello lists the `card-order` change (`unreadLook`), since an older view's strict look refuses a field it does not know.
A computer that controls the first mate from elsewhere keeps its own order in `card-order.json` beside its `appearance.json` (`docs/view.md`),
which an older version reads strictly;
no file means most urgent first.

# First-try test

Model: gpt-5. Run on 2026-12-01. Tokens are as OpenAI counted them.
The agent had only the core reference (`kadam explain --agent`) and the kadam tools; each page was then judged by saved checks it never saw.

| Page | Builds | Checks pass | Turns | kadam check runs | Input tokens | Output tokens |
| --- | --- | --- | --: | --: | --: | --: |
| Pricing page with tabs | yes | yes | 8 | 1 | 19815 | 5603 |
| Contact form | yes | yes | 14 | 3 | 41748 | 6537 |
| Shop page with a cart counter and a dialog | yes | yes | 10 | 1 | 31518 | 5539 |
| Todo app with search | yes | no | 30 | 9 | 146607 | 29616 |
| Shop that sends an order to its backend | yes | yes | 30 | 11 | 207301 | 30418 |

## Pricing page with tabs

Brief:

> A page titled "Plans". At the top, a big heading that says "Pricing".
> Under it, tabs with two tabs, Monthly and Yearly. The page starts on the Yearly tab.
> The Monthly tab shows "$12 a month" and a button "Start monthly".
> The Yearly tab shows "$120 a year" and a button "Start yearly".
> Give the section some padding and make it look tidy on phones too.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_outline, kadam_drive, done.

Kadam reported nothing: the first page it wrote was valid.


The saved checks:

```text
kadam test: 1 check, 7 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
The page title is "Plans".
A section:
    It is at most 1200px wide.
    It is centered.
    It has 24px padding.
    A big heading says "Pricing".
    After that, a 16px gap.
    Plans tabs:
        It starts on the yearly tab.
        The tabs are pills.
        Monthly tab:
            Text says "$12 a month".
            A button says "Start monthly".
        Yearly tab:
            Text says "$120 a year".
            A button says "Start yearly".
```

## Contact form

Brief:

> A page titled "Contact". A big heading that says "Contact us" and a line of gray text under it: "We answer within a day."
> A form with a field labelled "Name" (required), a field labelled "Email" that takes an email address (required),
> a larger box for a longer text labelled "Message", and a button that says "Send".
> Keep the form at most 480px wide.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_fix, write_file, kadam_check, write_file, kadam_check, kadam_outline, kadam_drive, done.

What Kadam did not take, the first time each came up:

- error KDM2001: I don't know "input" in: Text input labelled "Name"  
  `A text input labelled "Name". It is required.`
- error KDM3004: duplicate field-type declaration  
  `An email input labelled "Email". It accepts email addresses. It is required.`

The saved checks:

```text
kadam test: 1 check, 4 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A title says "Contact".
A big heading says "Contact us".
Small gray text, 18px, says "We answer within a day.".
A form:
    It sends to "https://example.com/contact".
    A text field labelled "Name". It is required.
    An email input labelled "Email". It is required.
    A text area labelled "Message".
    A button says "Send". It submits the form.
It is at most 480px wide.
```

## Shop page with a cart counter and a dialog

Brief:

> A page titled "Corner Shop". A navigation bar with the text "Corner Shop", a counter that shows only the number of items in the cart (it starts at 0),
> and a button "Checkout" that opens a dialog.
> Below, two product cards side by side: "Apples" with a button "Add apples", and "Pears" with a button "Add pears". Each button adds 1 to the counter.
> The dialog has a heading "Checkout" and a button "Place order" that closes the dialog.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_outline, kadam_drive, done.

Kadam reported nothing: the first page it wrote was valid.


The saved checks:

```text
kadam test: 1 check, 6 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4

Nav bar:
    It remembers count, a number that starts as 0.
    Text says "Corner Shop".
    Text says "0".
    The text shows count of nav1.
    A button called checkout says "Checkout".
    When clicked, open dialog "checkoutDialog".

A big heading says "Corner Shop".

Side by side with 12px gap:
    A card:
        A heading says "Apples".
        A button says "Add apples".
        When clicked, add 1 to count of nav1.
    A card:
        A heading says "Pears".
        A button says "Add pears".
        When clicked, add 1 to count of nav1.

A dialog called checkoutDialog:
    It starts hidden.
    A heading says "Checkout".
    A button says "Place order".
    It closes the dialog.
```

## Todo app with search

Brief:

> A page titled "Todos" with a big heading "My todos".
> A text box labelled "New todo" and a button "Add" that adds what was typed to the list of todos.
> Each todo shows its text and a button "Remove" that removes that todo. When there are no todos, show "Nothing to do".
> A search box labelled "Search": the list shows only the todos that contain the words typed into it.
> The todos are kept when the page is opened again.

Stopped: it did not finish in 30 turns.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, read_file, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, kadam_drive, kadam_outline, kadam_drive, write_file, kadam_check, kadam_drive, write_file, kadam_check, kadam_drive, write_file, kadam_check, kadam_fix, kadam_check, write_file, kadam_check, kadam_drive, kadam_drive.

What Kadam did not take, the first time each came up:

- error KDM3042: unknown data "todos"  
  `For each todo in todos:`
- error KDM3003: a text statement is not supported on a container  
  `A note called emptyNote says "Nothing to do".`
- error KDM3012: no element on this page remembers query  
  `A search input labelled "Search". Its words go into query.`
- error KDM3010: List is a list, and a list holds items (An item says "...")  
  `A list called todoList:`
- error KDM3045: this line describes loaded data, but this element does not load any  
  `When there are none, it shows emptyNote.`

The saved checks:

```text
checks/brief.check:1: expect "Nothing to do" shown
  problem: expected text1 to be shown, but it is hidden
kadam test: 1 of 1 check failed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A title says "Todos".
A big heading says "My todos".

A note called emptyNote:
    Text says "Nothing to do".
    It starts hidden.

Stacked:
    It remembers todos, a list where each todo has a title as text, kept across visits.
    It remembers query, a text that starts as "".

    Side by side with 12px gap:
        A search input labelled "Search". Its words go into query.
        A text field labelled "New todo".
        A button called add says "Add".
        When clicked, add the words of the new todo field to todos.

    For each todo in todos:
        When there are none, it shows emptyNote.
        in a list: Only where the title of todo contains query.
        A row:
            Text says "{the title of the todo}".
            A button says "Remove".
            When clicked, remove this todo.
```

## Shop that sends an order to its backend

Brief:

> A page titled "Corner Shop" with a big heading "Corner Shop".
> It loads its products from "/api/products"; each product has a name (text) and a price (a number). Show each product's name and price.
> While they load, show "Loading products"; when there are none, "No products"; if loading fails, "Products could not load".
> A line shows how many items are in the order, like "0 items", starting at 0, and a button "Add one" adds 1 to it.
> A button "Place order" sends the number of items to "/api/orders" (as count). When that works, show "Thanks, order placed"; when it fails, show "Order failed".
> While you try the page with kadam_drive, a stand-in backend answers GET /api/products and POST /api/orders.

Stopped: it did not finish in 30 turns.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_fix, kadam_check, read_file, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_fix, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, kadam_outline.

What Kadam did not take, the first time each came up:

- error KDM3010: List is a list, and a list holds items (An item says "...")  
  `A list called productsList:`
- error KDM3012: nothing on this page is called "thanks note"  
  `When it is sent, it shows the thanks note.`
- error KDM3012: nothing on this page is called "sorry note"  
  `When sending fails, it shows the sorry note.`
- error KDM2001: I don't know "note" in: A note called thanks note says "Thanks, order placed"  
  `A note called thanks note says "Thanks, order placed". It starts hidden.`
- error KDM2001: I don't know "note" in: A note called sorry note says "Order failed"  
  `A note called sorry note says "Order failed". It starts hidden.`
- error KDM3003: a text statement is not supported on a container  
  `A note called loadingNote says "Loading products". It starts hidden.`
- error KDM3012: while loading names "loadingNote", which is not an element inside productsList  
  `While loading, it shows loadingNote.`
- error KDM3012: when there are none names "emptyNote", which is not an element inside productsList  
  `When there are none, it shows emptyNote.`
- error KDM3012: when loading fails names "errorNote", which is not an element inside productsList  
  `When loading fails, it shows errorNote.`
- error KDM3042: unknown data "products"  
  `For each product in products:`
- error KDM3010: a list item must be inside a list or a numbered list  
  `An item says "{the name of the product}: {the price of the product}".`
- error KDM3045: products is loaded but no list shows it  
  `It remembers products, a list where each product has a name as text and a price as a number.`
- error KDM3045: errorNote loads products but does not say what each record has  
  `It loads products from "/api/products".`
- error KDM3012: while loading names "loadingNote", which is not an element inside errorNote  
  `While loading, it shows loadingNote.`
- error KDM3012: when there are none names "emptyNote", which is not an element inside errorNote  
  `When there are none, it shows emptyNote.`
- error KDM3012: when loading fails names "errorNote", which is not an element inside errorNote  
  `When loading fails, it shows errorNote.`
- error KDM3005: loadingNote is shown and hidden by the data, so it cannot also be hidden by another statement  
  `While loading, it shows loadingNote.`
- error KDM3005: emptyNote is shown and hidden by the data, so it cannot also be hidden by another statement  
  `When there are none, it shows emptyNote.`
- error KDM3005: errorNote is shown and hidden by the data, so it cannot also be hidden by another statement  
  `When loading fails, it shows errorNote.`

The saved checks:

```text
kadam test: 1 check, 7 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A title says "Corner Shop".
A big heading says "Corner Shop".
After that, a 24px gap.

A panel called productsList:
    It loads products from "/api/products".
    Each product has a name as text and a price as a number.
    While loading, it shows loadingNote.
    When there are none, it shows emptyNote.
    When loading fails, it shows errorNote.
    A note called loadingNote:
        Text says "Loading products".
    A note called emptyNote:
        Text says "No products".
    A note called errorNote:
        Text says "Products could not load".
    For each product in products:
        A row:
            Text says "{the name of the product}".
            Text says "{the price of the product}".

After that, a 24px gap.

A box called order:
    It remembers count, a number that starts as 0.
    Text says "{count} items".
    A button called addOne says "Add one".
    When clicked, add 1 to count of order.
    After that, a 12px gap.
    A button called placeOrder says "Place order".
    When clicked, send count of order to "/api/orders".
    When it is sent, it shows thanksNote.
    When sending fails, it shows sorryNote.

A note called thanksNote:
    It starts hidden.
    Text says "Thanks, order placed".
A note called sorryNote:
    It starts hidden.
    Text says "Order failed".
```


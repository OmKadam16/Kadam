# First-try test

Model: gpt-5. Run on 2026-12-02. Tokens are as OpenAI counted them.
The agent had only the core reference (`kadam explain --agent`) and the kadam tools; each page was then judged by saved checks it never saw.

| Page | Builds | Checks pass | Turns | kadam check runs | Input tokens | Output tokens |
| --- | --- | --- | --: | --: | --: | --: |
| Pricing page with tabs | yes | yes | 12 | 2 | 37674 | 5496 |
| Contact form | yes | yes | 10 | 1 | 29654 | 4801 |
| Shop page with a cart counter and a dialog | yes | yes | 9 | 1 | 27388 | 3300 |
| Todo app with search | no | no | 30 | 10 | 167319 | 39105 |
| Shop that sends an order to its backend | yes | yes | 14 | 2 | 58066 | 7904 |

## Pricing page with tabs

Brief:

> A page titled "Plans". At the top, a big heading that says "Pricing".
> Under it, tabs with two tabs, Monthly and Yearly. The page starts on the Yearly tab.
> The Monthly tab shows "$12 a month" and a button "Start monthly".
> The Yearly tab shows "$120 a year" and a button "Start yearly".
> Give the section some padding and make it look tidy on phones too.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, read_file, kadam_fix, write_file, kadam_check, kadam_drive, done.

What Kadam did not take, the first time each came up:

- error KDM3004: duplicate padding-left and padding-right declaration  
  `It has 16px padding on the left and right.`

The saved checks:

```text
kadam test: 1 check, 7 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A title says "Plans".
A big heading says "Pricing".
After that, a 16px gap.
A section:
    It has 24px padding.
    It is at most 1200px wide.
    It is centered.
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

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_outline, kadam_drive, done.

Kadam reported nothing: the first page it wrote was valid.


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
    It is at most 480px wide.
    A text field labelled "Name". It is required.
    An email input labelled "Email". It is required.
    A text area labelled "Message".
    A button says "Send". It submits the form.
```

## Shop page with a cart counter and a dialog

Brief:

> A page titled "Corner Shop". A navigation bar with the text "Corner Shop", a counter that shows only the number of items in the cart (it starts at 0),
> and a button "Checkout" that opens a dialog.
> Below, two product cards side by side: "Apples" with a button "Add apples", and "Pears" with a button "Add pears". Each button adds 1 to the counter.
> The dialog has a heading "Checkout" and a button "Place order" that closes the dialog.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_outline, kadam_drive, done.

Kadam reported nothing: the first page it wrote was valid.


The saved checks:

```text
kadam test: 1 check, 6 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A title says "Corner Shop".

Nav bar called nav1:
    It remembers count, a number that starts as 0.
    A heading says "Corner Shop".
    Text says "0". The text shows count of nav1.
    A button called checkout says "Checkout". When clicked, open dialog "checkoutDialog".

Side by side with 12px gap:
    A card:
        A heading says "Apples".
        A button says "Add apples". When clicked, add 1 to count of nav1.
    A card:
        A heading says "Pears".
        A button says "Add pears". When clicked, add 1 to count of nav1.

A dialog called checkoutDialog:
    It starts hidden.
    A heading says "Checkout".
    A button says "Place order". When clicked, hide "checkoutDialog".
```

## Todo app with search

Brief:

> A page titled "Todos" with a big heading "My todos".
> A text box labelled "New todo" and a button "Add" that adds what was typed to the list of todos.
> Each todo shows its text and a button "Remove" that removes that todo. When there are no todos, show "Nothing to do".
> A search box labelled "Search": the list shows only the todos that contain the words typed into it.
> The todos are kept when the page is opened again.

Stopped: it did not finish in 30 turns.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, write_file, kadam_check, kadam_reference, write_file, kadam_check, write_file, kadam_check, read_file, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, read_file, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, kadam_fix, kadam_reference, write_file.

What Kadam did not take, the first time each came up:

- error KDM2001: I don't know the sentence: Only where the title of todo contains query  
  `Only where the title of todo contains query.`
- error KDM2001: I don't know the sentence: only where the title of todo contains query  
  `only where the title of todo contains query`
- error KDM2002: malformed data list line  
  `Only where the title contains query.`
- error KDM2001: I don't know the sentence: Under For each todo in todos: Only where the title of todo contains query  
  `Under For each todo in todos: Only where the title of todo contains query.`
- error KDM3003: an it remembers todos statement is not supported on a section heading  
  `It remembers todos, a list where each todo has a title as text, kept across visits.`
- error KDM2001: I don't know "contains" in: Under For each todo in todos: Only where the name of todo contains query  
  `Under For each todo in todos: Only where the name of todo contains query.`

The saved checks:

```text
not run: the page does not build
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A title says "Todos".

A section:
    It remembers query, a text that starts as "".
    It remembers todos, a list where each todo has a title as text, kept across visits.
    A note called emptyNote says "Nothing to do".
    When there are none, it shows emptyNote.

    A big heading says "My todos".

    Side by side with 12px gap:
        A text field labelled "New todo".
        A button called add says "Add".
        When clicked, add the words of the new todo field to todos.

    A search input labelled "Search".
    Its words go into query.

    Under For each todo in todos: Only where the title of todo contains query.
    For each todo in todos:
        Side by side with 12px gap:
            Text says "{title}".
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

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, write_file, kadam_check, kadam_drive, done.

What Kadam did not take, the first time each came up:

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
The page title is "Corner Shop".
A big heading says "Corner Shop".

A note called loadingNote says "Loading products".
A note called emptyNote says "No products".
A note called errorNote says "Products could not load".
A note called thanksNote says "Thanks, order placed". It starts hidden.
A note called sorryNote says "Order failed". It starts hidden.

Section:
    It loads products from "/api/products".
    Each product has a name as text and a price as a number.
    While loading, it shows loadingNote.
    When there are none, it shows emptyNote.
    When loading fails, it shows errorNote.
    For each product in products:
        Text says "{the name of the product} - {the price of the product}".

A box called orderBox:
    It remembers count, a number that starts as 0.
    Text says "{count} items".
    A button called addOne says "Add one". When clicked, add 1 to count of orderBox.
    A button called placeOrder says "Place order". When clicked, send count of orderBox to "/api/orders". When it is sent, it shows thanksNote. When sending fails, it shows sorryNote.
```


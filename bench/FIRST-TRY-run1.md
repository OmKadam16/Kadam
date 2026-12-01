# First-try test

Model: gpt-5. Run on 2026-12-01. Tokens are as OpenAI counted them.
The agent had only the core reference (`kadam explain --agent`) and the kadam tools; each page was then judged by saved checks it never saw.

| Page | Builds | Checks pass | Turns | kadam check runs | Input tokens | Output tokens |
| --- | --- | --- | --: | --: | --: | --: |
| Pricing page with tabs | yes | yes | 13 | 2 | 42123 | 4878 |
| Contact form | yes | yes | 17 | 5 | 60826 | 8172 |
| Shop page with a cart counter and a dialog | no | no | 30 | 10 | 182129 | 35786 |

## Pricing page with tabs

Brief:

> A page titled "Plans". At the top, a big heading that says "Pricing".
> Under it, tabs with two tabs, Monthly and Yearly. The page starts on the Yearly tab.
> The Monthly tab shows "$12 a month" and a button "Start monthly".
> The Yearly tab shows "$120 a year" and a button "Start yearly".
> Give the section some padding and make it look tidy on phones too.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_fix, read_file, write_file, kadam_check, kadam_outline, kadam_drive, done.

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
The page description says "Plans".
A container:
    It is at most 1200px wide.
    It is centered.
    It has 16px padding on the left and right.
    A big heading says "Pricing".
    After that, a 16px gap.
    Plans tabs:
        It starts on the yearly tab.
        The tabs are pills.
        Monthly tab:
            Text says "$12 a month".
            A big black button says "Start monthly".
        Yearly tab:
            Text says "$120 a year".
            A big black button says "Start yearly".
```

## Contact form

Brief:

> A page titled "Contact". A big heading that says "Contact us" and a line of gray text under it: "We answer within a day."
> A form with a field labelled "Name" (required), a field labelled "Email" that takes an email address (required),
> a larger box for a longer text labelled "Message", and a button that says "Send".
> Keep the form at most 480px wide.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_fix, kadam_check, read_file, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, kadam_drive, done.

What Kadam did not take, the first time each came up:

- error KDM2001: I don't know the sentence: The page title is "Contact"  
  `The page title is "Contact".`
- error KDM2001: the lines under "A text field." are indented, but it does not end with a colon  
  `A text field.`
- error KDM2001: the lines under "An input field." are indented, but it does not end with a colon  
  `An input field.`
- error KDM2001: the lines under "A text area." are indented, but it does not end with a colon  
  `A text area.`
- error KDM2001: the lines under "A button says "Send"." are indented, but it does not end with a colon  
  `A button says "Send".`
- error KDM3003: an it submits the form statement is not supported on a container  
  `It submits the form.`
- error KDM4003: referenced asset 'assets/icon.png' does not exist  
  `The page icon is "assets/icon.png".`
- error KDM3009: "form1" requires a destination  
  `A form:`
- error KDM3005: a submit button must be inside a form  
  `It submits the form.`

The saved checks:

```text
kadam test: 1 check, 4 expectations, all passed
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
The page is called "Contact".
A big heading says "Contact us".
Small gray text says "We answer within a day.".
After that, a 24px gap.
A form:
    It sends to "https://example.com/contact".
    It is at most 480px wide.
    A text field:
        The label says "Name".
        It is required.
    An input field:
        The label says "Email".
        It accepts email addresses.
        It is required.
    A text area:
        The label says "Message".
    A button says "Send".
    It submits the form.
```

## Shop page with a cart counter and a dialog

Brief:

> A page titled "Corner Shop". A navigation bar with the text "Corner Shop", a counter that shows only the number of items in the cart (it starts at 0),
> and a button "Checkout" that opens a dialog.
> Below, two product cards side by side: "Apples" with a button "Add apples", and "Pears" with a button "Add pears". Each button adds 1 to the counter.
> The dialog has a heading "Checkout" and a button "Place order" that closes the dialog.

Stopped: it did not finish in 30 turns.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_outline, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, write_file, kadam_check, kadam_drive, kadam_drive, kadam_drive, kadam_drive, write_file, kadam_check.

What Kadam did not take, the first time each came up:

- error KDM3012: no element named "nav1" on this page  
  `Text says "0". The text shows count of nav1.`
- error KDM3012: checkout is not a dialog  
  `A button called checkout says "Checkout". When clicked, open dialog "checkoutDialog".`
- error KDM2001: I don't know the sentence: The page remembers cartCount, a number that starts as 0  
  `The page remembers cartCount, a number that starts as 0.`
- error KDM3012: no element named "nav" on this page  
  `Text says "0". The text shows count of nav.`
- error KDM3005: the text shows <state> [of <element>]  
  `Text says "0". The text shows count of the cart panel.`
- error KDM3005: add is add <number> to <state> [of <element>]  
  `A button called addApples says "Add apples". When clicked, add 1 to count of the cart panel.`
- error KDM3012: no element named "cart1" on this page  
  `Text says "0". The text shows count of cart1.`
- error KDM3012: no element named "cart" on this page  
  `A button called addApples says "Add apples". When clicked, add 1 to count of cart.`
- error KDM3012: no element named "checkoutDialog" on this page  
  `A button called checkoutButton says "Checkout". When clicked, open dialog "checkoutDialog".`

The saved checks:

```text
not run: the page does not build
```

The page it wrote:

```kdm
// pages/home.kdm
kadam 0.4
A big heading says "Corner Shop".
A container called app:
    It remembers count, a number that starts as 0.
    Nav bar:
        Text says "Corner Shop".
        Text says "0". The text shows count.
        A button called checkoutButton says "Checkout". When clicked, open dialog "checkoutDialog".
    After that, a 24px gap.
    Side by side with 12px gap:
        A card:
            A heading says "Apples".
            A button called addApples says "Add apples". When clicked, add 1 to count.
        A card:
            A heading says "Pears".
            A button called addPears says "Add pears". When clicked, add 1 to count.
A dialog called checkoutDialog:
    It starts hidden.
    A heading says "Checkout".
    A button called placeOrder says "Place order". It closes the dialog.
```


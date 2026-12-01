# First-try test

Model: gpt-5. Run on 2026-12-01. Tokens are as OpenAI counted them.
The agent had only the core reference (`kadam explain --agent`) and the kadam tools; each page was then judged by saved checks it never saw.

| Page | Builds | Checks pass | Turns | kadam check runs | Input tokens | Output tokens |
| --- | --- | --- | --: | --: | --: | --: |
| Pricing page with tabs | yes | yes | 15 | 3 | 43649 | 15996 |
| Contact form | yes | yes | 15 | 4 | 49376 | 7054 |
| Shop page with a cart counter and a dialog | yes | yes | 9 | 1 | 26356 | 5110 |

## Pricing page with tabs

Brief:

> A page titled "Plans". At the top, a big heading that says "Pricing".
> Under it, tabs with two tabs, Monthly and Yearly. The page starts on the Yearly tab.
> The Monthly tab shows "$12 a month" and a button "Start monthly".
> The Yearly tab shows "$120 a year" and a button "Start yearly".
> Give the section some padding and make it look tidy on phones too.

Tools used, in order: kadam_reference, kadam_reference, write_file, kadam_check, kadam_drive, kadam_outline, write_file, kadam_check, kadam_drive, kadam_drive, kadam_drive, kadam_reference, kadam_check, done.

Kadam reported nothing: the first page it wrote was valid.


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
    It has 24px padding.
    A big heading says "Pricing".
    After that, a 16px gap.
    Plans tabs:
        It starts on the yearly tab.
        The tabs are pills.
        Monthly tab:
            Text says "$12 a month".
            After that, a 12px gap.
            A big black button says "Start monthly".
        Yearly tab:
            Text says "$120 a year".
            After that, a 12px gap.
            A big black button says "Start yearly".
```

## Contact form

Brief:

> A page titled "Contact". A big heading that says "Contact us" and a line of gray text under it: "We answer within a day."
> A form with a field labelled "Name" (required), a field labelled "Email" that takes an email address (required),
> a larger box for a longer text labelled "Message", and a button that says "Send".
> Keep the form at most 480px wide.

Tools used, in order: kadam_reference, kadam_reference, kadam_reference, kadam_reference, kadam_reference, write_file, kadam_check, kadam_fix, kadam_check, write_file, kadam_check, write_file, kadam_check, kadam_drive, done.

What Kadam did not take, the first time each came up:

- error KDM2001: the lines under "A button says "Send"." are indented, but it does not end with a colon  
  `A button says "Send".`
- error KDM3003: an it submits the form statement is not supported on a container  
  `It submits the form.`
- error KDM3009: "form1" requires a destination  
  `A form:`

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
    It is at most 480px wide.
    It sends to "https://example.com/contact".
    A text field. The label says "Name". It is required.
    A text field. The label says "Email". It accepts email addresses. It is required.
    A text area. The label says "Message".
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
A big heading says "Corner Shop".

Nav bar called nav1:
    It remembers count, a number that starts as 0.
    Text says "Corner Shop".
    A text called itemCount says "0". The text shows count of nav1.
    A button called checkout says "Checkout". When clicked, open dialog "checkoutDialog".

Side by side with 12px gap:
    A card:
        A heading says "Apples".
        A button called addApples says "Add apples". When clicked, add 1 to count of nav1.
    A card:
        A heading says "Pears".
        A button called addPears says "Add pears". When clicked, add 1 to count of nav1.

A dialog called checkoutDialog:
    It starts hidden.
    When the Escape key is pressed, it is hidden.
    A heading says "Checkout".
    A button called placeOrder says "Place order". When clicked, it closes the dialog.
```


# Test design example for delivery eligibility

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

Assume the scope covers membership, the free-delivery threshold, and the distance limit. Start with a valid member placing an in-range order and receiving the expected delivery option. Reuse the owning rule suite for the remaining cases and hold the other eligibility conditions valid in each one.

| Rule | Required case IDs and coverage | Count |
|---|---|---:|
| Membership | `MEM-1` member and `MEM-2` non-member. Use a ฿4,500 order and expect paid delivery or denial respectively. | 2 |
| Free delivery | `FEE-1` ฿9,999.99 pays ฿250, `FEE-2` ฿10,000 is free, and `FEE-3` ฿10,000.01 is free. | 3 |
| Distance | `DIST-1` 19.99 km and `DIST-2` 20 km are eligible. `DIST-3` 20.01 km is denied. This example uses a precision of 0.01 km. | 3 |

If checkout is in scope, add `CHECKOUT-1` paid delivery, `CHECKOUT-2` free delivery at the eligible limits, `CHECKOUT-3` a ฿10,000 order denied because it is out of range, and `CHECKOUT-4` a high-value order denied because the customer is a non-member. A plan with both layers can require **8/8 rule-level cases** and **4/4 checkout scenarios**. Name the local check commands that enforce these targets before [implementation exit](../../overdrive-implement/references/implementation.md#implementation-exit).

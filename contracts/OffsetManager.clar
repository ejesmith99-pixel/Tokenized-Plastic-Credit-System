(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-AMOUNT u101)
(define-constant ERR-INVALID-PROJECT-ID u102)
(define-constant ERR-INSUFFICIENT-FUNDS u103)
(define-constant ERR-PROJECT-NOT-REGISTERED u104)
(define-constant ERR-TRANSFER-FAILED u105)
(define-constant ERR-MINT-FAILED u106)
(define-constant ERR-INVALID-PRICE u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-MIN-AMOUNT u110)
(define-constant ERR-INVALID-MAX-AMOUNT u111)
(define-constant ERR-UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-MAX-OFFSETS-EXCEEDED u114)
(define-constant ERR-INVALID-OFFSET-TYPE u115)
(define-constant ERR-INVALID-FEE-RATE u116)
(define-constant ERR-INVALID-ORACLE u117)
(define-constant ERR-INVALID-LOCATION u118)
(define-constant ERR-INVALID-CURRENCY u119)
(define-constant ERR-INVALID-STATUS u120)
(define-constant ERR-ALREADY-OFFSET u121)
(define-constant ERR-INVALID-USER u122)
(define-constant ERR-POOL-FULL u123)
(define-constant ERR-ORACLE-FAILED u124)
(define-constant ERR-INVALID-DECIMALS u125)

(define-data-var next-offset-id uint u0)
(define-data-var max-offsets uint u10000)
(define-data-var credit-price uint u100)
(define-data-var authority-contract (optional principal) none)
(define-data-var token-contract principal 'SP000000000000000000002Q6VF78.plastic-credit-token)
(define-data-var pool-contract principal 'SP000000000000000000002Q6VF78.funding-pool)
(define-data-var oracle-contract principal 'SP000000000000000000002Q6VF78.verification-oracle)
(define-data-var fee-rate uint u5)
(define-data-var min-amount uint u1)
(define-data-var max-amount uint u1000000)
(define-data-var decimals uint u6)

(define-map offsets
  uint
  {
    user: principal,
    amount: uint,
    project-id: uint,
    timestamp: uint,
    offset-type: (string-utf8 50),
    fee-paid: uint,
    location: (string-utf8 100),
    currency: (string-utf8 20),
    status: bool
  }
)

(define-map offsets-by-user
  principal
  (list 100 uint))

(define-map offset-updates
  uint
  {
    update-amount: uint,
    update-project-id: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-offset (id uint))
  (map-get? offsets id)
)

(define-read-only (get-offset-updates (id uint))
  (map-get? offset-updates id)
)

(define-read-only (get-offsets-for-user (user principal))
  (default-to (list) (map-get? offsets-by-user user))
)

(define-private (validate-amount (amount uint))
  (if (and (>= amount (var-get min-amount)) (<= amount (var-get max-amount)))
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-project-id (project-id uint))
  (if (> project-id u0)
      (ok true)
      (err ERR-INVALID-PROJECT-ID))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-offset-type (type (string-utf8 50)))
  (if (or (is-eq type "plastic") (is-eq type "carbon") (is-eq type "waste"))
      (ok true)
      (err ERR-INVALID-OFFSET-TYPE))
)

(define-private (validate-fee-rate (rate uint))
  (if (<= rate u10)
      (ok true)
      (err ERR-INVALID-FEE-RATE))
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-currency (cur (string-utf8 20)))
  (if (or (is-eq cur "STX") (is-eq cur "USD") (is-eq cur "BTC"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-private (validate-status (status bool))
  (ok true)
)

(define-private (calculate-fee (amount uint))
  (/ (* amount (var-get fee-rate)) u100)
)

(define-private (calculate-total-cost (amount uint))
  (* amount (var-get credit-price))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-credit-price (new-price uint))
  (begin
    (asserts! (> new-price u0) (err ERR-INVALID-PRICE))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set credit-price new-price)
    (ok true)
  )
)

(define-public (set-fee-rate (new-rate uint))
  (begin
    (try! (validate-fee-rate new-rate))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set fee-rate new-rate)
    (ok true)
  )
)

(define-public (set-min-amount (new-min uint))
  (begin
    (asserts! (> new-min u0) (err ERR-INVALID-MIN-AMOUNT))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set min-amount new-min)
    (ok true)
  )
)

(define-public (set-max-amount (new-max uint))
  (begin
    (asserts! (> new-max (var-get min-amount)) (err ERR-INVALID-MAX-AMOUNT))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-amount new-max)
    (ok true)
  )
)

(define-public (purchase-credits
  (amount uint)
  (project-id uint)
  (offset-type (string-utf8 50))
  (location (string-utf8 100))
  (currency (string-utf8 20))
)
  (let (
        (next-id (var-get next-offset-id))
        (current-max (var-get max-offsets))
        (authority (var-get authority-contract))
        (total-cost (calculate-total-cost amount))
        (fee (calculate-fee total-cost))
        (net-amount (- total-cost fee))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-OFFSETS-EXCEEDED))
    (try! (validate-amount amount))
    (try! (validate-project-id project-id))
    (try! (validate-offset-type offset-type))
    (try! (validate-location location))
    (try! (validate-currency currency))
    (asserts! (>= (stx-get-balance tx-sender) total-cost) (err ERR-INSUFFICIENT-FUNDS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? fee tx-sender authority-recipient))
    )
    (try! (stx-transfer? net-amount tx-sender (var-get pool-contract)))
    (try! (contract-call? .plastic-credit-token mint amount tx-sender))
    (map-set offsets next-id
      {
        user: tx-sender,
        amount: amount,
        project-id: project-id,
        timestamp: block-height,
        offset-type: offset-type,
        fee-paid: fee,
        location: location,
        currency: currency,
        status: true
      }
    )
    (map-set offsets-by-user tx-sender
      (unwrap! (as-max-len? (append (get-offsets-for-user tx-sender) next-id) u100) (err ERR-INVALID-UPDATE-PARAM))
    )
    (var-set next-offset-id (+ next-id u1))
    (print { event: "credits-purchased", id: next-id, amount: amount })
    (ok next-id)
  )
)

(define-public (update-offset
  (offset-id uint)
  (update-amount uint)
  (update-project-id uint)
)
  (let ((offset (map-get? offsets offset-id)))
    (match offset
      o
        (begin
          (asserts! (is-eq (get user o) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-amount update-amount))
          (try! (validate-project-id update-project-id))
          (map-set offsets offset-id
            (merge o
              {
                amount: update-amount,
                project-id: update-project-id,
                timestamp: block-height
              }
            )
          )
          (map-set offset-updates offset-id
            {
              update-amount: update-amount,
              update-project-id: update-project-id,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "offset-updated", id: offset-id })
          (ok true)
        )
      (err ERR-INVALID-UPDATE-PARAM)
    )
  )
)

(define-public (get-offset-count)
  (ok (var-get next-offset-id))
)

(define-public (verify-offset (id uint))
  (let ((offset (map-get? offsets id)))
    (match offset
      o
        (ok (get status o))
      (err ERR-INVALID-STATUS)
    )
  )
)
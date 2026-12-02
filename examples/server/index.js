const express = require('express')
const cors = require('cors')
const { createFormToken } = require('./createPayment')
const hmacSHA256 = require('crypto-js/hmac-sha256')
const Hex = require('crypto-js/enc-hex')
const app = express()
const port = 3000
const assetDomain = '~~CHANGE_ME_ENDPOINT~~'

app.use(cors())

// Body parser
app.use(express.urlencoded({ extended: true }))
app.use(express.json())

/**
 * Generates a payment token for the given configuration
 */
app.post('/createPayment', async (req, res) => {
  const paymentConf = req.body.paymentConf

  try {
    const formToken = await createFormToken(paymentConf)
    res.send(formToken)
  } catch (error) {
    res.status(500).send(error)
  }
})

/**
 * Validates the given payment data (hash)
 */
app.post('/validatePayment', (req, res) => {
  const answer = req.body.clientAnswer
  const hash = req.body.hash
  const answerHash = Hex.stringify(
    hmacSHA256(JSON.stringify(answer), '~~CHANGE_ME_HMAC_SHA256_KEY~~')
  )
  if (hash === answerHash) res.status(200).send('Valid payment')
  else res.status(500).send('Payment hash mismatch')
})

app.get('/integrity', async (_req, res) => {
  try {
    const manifestUrl = new URL(
      '/static/js/krypton-client/V4.0/version.json',
      assetDomain
    )
    const response = await fetch(manifestUrl, {
      signal: AbortSignal.timeout(5000)
    })
    if (!response.ok)
      throw new Error(`Asset manifest returned ${response.status}`)

    const { integrity } = await response.json()
    if (typeof integrity?.['kr-payment-form.min.js'] !== 'string') {
      throw new Error(
        'Asset manifest is missing the payment SDK integrity hash'
      )
    }

    res.json({ domain: manifestUrl.origin, integrity })
  } catch (error) {
    console.error('Could not retrieve payment asset integrity:', error)
    res
      .status(502)
      .json({ error: 'Could not retrieve payment asset integrity' })
  }
})

app.listen(port, () => {
  console.log(`Example app listening at http://localhost:${port}`)
})

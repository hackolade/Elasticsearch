const { isIPv6 } = require('node:net');
const { hckFetch } = require('@hackolade/fetch');
const { errors } = require('elasticsearch');
const ConnectionAbstract = require('elasticsearch/src/lib/connection');

// The client gives a RequestTypeError to the caller at once. After any other error it tries again, and with a single host
// it ends with "No Living connections", which hides the certificate problem.
const toClientError = error =>
	error.message.startsWith('net::ERR_CERT_')
		? Object.assign(new errors.RequestTypeError(), { message: error.message })
		: error;

const getUrl = ({ host, params }) => {
	const url = host.makeUrl(params);

	return isIPv6(host.host) ? url.replace(host.host, `[${host.host}]`) : url;
};

const sendRequest = async ({ host, params, signal }) => {
	const response = await hckFetch(getUrl({ host, params }), {
		method: params.method,
		headers: host.getHeaders(params.headers) ?? {},
		body: params.body,
		signal,
		cache: 'no-store',
		// Chromium would send the user name and password to the host it is redirected to
		redirect: 'error',
	});

	return {
		body: await response.text(),
		status: response.status,
		headers: Object.fromEntries(response.headers),
	};
};

class HckFetchConnection extends ConnectionAbstract {
	// The client handles timeouts itself: it calls the returned function to abort the request
	request(params, cb) {
		const abortController = new AbortController();

		sendRequest({ host: this.host, params, signal: abortController.signal }).then(
			({ body, status, headers }) => cb(undefined, body, status, headers),
			error => cb(toClientError(error)),
		);

		return () => abortController.abort();
	}
}

module.exports = { HckFetchConnection };

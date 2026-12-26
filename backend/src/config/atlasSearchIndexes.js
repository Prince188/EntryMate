/**
 * MongoDB Atlas Search ($search) index definitions.
 * Apply these in MongoDB Atlas → Database → Search → Create Index (JSON Editor),
 * or via Atlas Admin API. The backend uses MongoDB $text indexes natively in all
 * environments and switches to $search when ATLAS_SEARCH_ENABLED=true.
 */
module.exports = {
  visitors: {
    name: 'visitors_search',
    collectionName: 'visitors',
    definition: {
      mappings: {
        dynamic: false,
        fields: {
          companyId: { type: 'objectId' },
          fullName: { type: 'string', analyzer: 'lucene.standard' },
          phone: { type: 'string', analyzer: 'lucene.keyword' },
          email: { type: 'string', analyzer: 'lucene.standard' },
          organization: { type: 'string', analyzer: 'lucene.standard' },
        },
      },
    },
  },
  companies: {
    name: 'companies_search',
    collectionName: 'companies',
    definition: {
      mappings: {
        dynamic: false,
        fields: {
          status: { type: 'token' },
          companyName: { type: 'string', analyzer: 'lucene.standard' },
          companyCode: { type: 'string', analyzer: 'lucene.keyword' },
          email: { type: 'string', analyzer: 'lucene.standard' },
          city: { type: 'string', analyzer: 'lucene.standard' },
        },
      },
    },
  },
  users: {
    name: 'users_search',
    collectionName: 'users',
    definition: {
      mappings: {
        dynamic: false,
        fields: {
          companyId: { type: 'objectId' },
          fullName: { type: 'string', analyzer: 'lucene.standard' },
          email: { type: 'string', analyzer: 'lucene.standard' },
          employeeId: { type: 'string', analyzer: 'lucene.keyword' },
          department: { type: 'string', analyzer: 'lucene.standard' },
        },
      },
    },
  },
};
